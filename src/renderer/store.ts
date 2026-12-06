import { KeyController } from '../core/controller';
import { normalizeCode } from '../core/keyboard-layout';
import { parseKeymap, serializeKeymap } from '../core/keymap';
import { boardFileName, parsePresets, presetFromSlot, serializePresets, upsertPreset, type SlotPreset } from '../core/presets';
import { BoardSession, type BoardSource, type SlotPatch } from '../core/session';
import { slotId, type Keymap, type SlotSettings } from '../core/types';
import { isAudioPath } from '../shared/api';
import { AudioEngine } from './audio';
import { layoutLabels } from './layout';

const api = () => window.soundboard;

export type StatusKind = 'info' | 'ok' | 'error';

/** Dialog hooks the React layer provides (name prompt, confirm). */
export interface UiPrompts {
  askName(title: string, initial: string): Promise<string | null>;
  confirm(message: string, action?: string): Promise<boolean>;
}

/** Inputs that take typed characters; while focused, keys must not trigger sounds. */
function isTypingTarget(t: EventTarget | null): boolean {
  if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return true;
  if (t instanceof HTMLInputElement) return ['text', 'number', 'search'].includes(t.type);
  if (!(t instanceof HTMLElement)) return false;
  // Open select menus (type-ahead) and dialogs own the keyboard.
  return t.isContentEditable || !!t.closest('[role="listbox"],[role="dialog"],[role="alertdialog"],[role="menu"]');
}

const modalOpen = () => !!document.querySelector('[role="dialog"],[role="alertdialog"]');

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * App state + actions outside React. Components subscribe via useStore();
 * every change calls notify(), which bumps `version` and re-renders.
 */
export class Store {
  readonly session = new BoardSession();
  readonly engine: AudioEngine;
  private readonly controller: KeyController;

  labels = new Map<string, string>();
  presets: SlotPreset[] = [];
  boards: string[] = [];
  readonly missing = new Set<string>();
  readonly loading = new Set<string>();
  selected: string | null = null;
  editShift = false;
  shiftHeld = false;
  panelOpen = true;
  status: { msg: string; kind: StatusKind } = { msg: 'Ready.', kind: 'info' };

  prompts: UiPrompts = {
    askName: async () => null,
    confirm: async (m) => window.confirm(m),
  };

  private version = 0;
  private listeners = new Set<() => void>();
  private autosaveTimer: number | undefined;

  constructor() {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.engine = new AudioEngine(ctx, (id) => this.session.slot(id));
    this.controller = new KeyController(this.engine, (id) => this.session.slot(id)?.mode ?? null);
    this.engine.onVoiceChange = () => this.notify();
  }

  // ---------- subscription ----------

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getVersion = (): number => this.version;

  notify(): void {
    this.version++;
    const mark = this.session.dirty ? ' •' : '';
    document.title = `PaNorth Keys — ${this.session.displayName()}${mark}`;
    for (const fn of this.listeners) fn();
  }

  /** Re-render after changing session/engine directly. */
  refreshAll(): void {
    this.notify();
  }

  // ---------- startup ----------

  async init(): Promise<void> {
    this.labels = await layoutLabels();
    this.attachKeyboard();
    this.presets = parsePresets((await api().loadSettingsPresets()) ?? '');
    await this.refreshBoards();

    const auto = await api().autoload();
    if (auto) {
      try {
        this.session.restoreAutosave(auto);
        await this.afterBoardChange('Restored last session.');
      } catch (e) {
        this.setStatus(`Could not restore last session: ${errMsg(e)}`, 'error');
      }
    }
    this.notify();
  }

  // ---------- keyboard ----------

  private attachKeyboard(): void {
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.code === 'Escape') {
          this.panic();
          return; // not prevented, so an open dialog/menu still closes
        }
        if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
          e.preventDefault();
          void this.save();
          return;
        }
        if (isTypingTarget(e.target) || modalOpen()) return;
        if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) {
          e.preventDefault();
          void this.undo();
          return;
        }
        if (e.altKey && !e.ctrlKey && !e.metaKey && !e.repeat) {
          // Alt (Option on Mac) + key: stop that key.
          e.preventDefault();
          this.controller.stopKey(normalizeCode(e.code), e.shiftKey);
          return;
        }
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key === 'Shift') {
          this.setShiftHeld(true);
          return;
        }
        const code = normalizeCode(e.code);
        if (code === 'Delete') {
          e.preventDefault();
          this.deleteSelected();
          return;
        }
        const ctx = this.engine.ctx;
        if (ctx instanceof AudioContext && ctx.state !== 'running') void ctx.resume();
        if (this.session.slot(slotId(code, e.shiftKey))) e.preventDefault();
        this.controller.keyDown(code, e.shiftKey, e.repeat);
      },
      true,
    );

    window.addEventListener(
      'keyup',
      (e) => {
        if (e.key === 'Shift') this.setShiftHeld(false);
        this.controller.keyUp(normalizeCode(e.code)); // always, so a hold key can never get stuck
      },
      true,
    );

    window.addEventListener('blur', () => {
      this.controller.releaseHeld();
      this.setShiftHeld(false);
    });

    // Never let a dropped file navigate the window.
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('drop', (e) => e.preventDefault());

    // Clicked controls must not keep focus: Space/Enter would re-activate them mid-show.
    document.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button');
      if (b && !b.closest('[role="dialog"],[role="alertdialog"],[role="listbox"]')) b.blur();
    });
    document.addEventListener('pointerup', () => {
      const a = document.activeElement;
      if (a instanceof HTMLElement && a.getAttribute('role') === 'slider') a.blur();
    });
  }

  /** Mouse press on a pad: select it for editing (never plays; use the keyboard or Play). */
  padDown(code: string): void {
    if (this.selected !== code) this.select(code);
  }

  /** Double-click (or the key menu): play the key's sound; a playing toggle key stops instead. */
  playKey(code: string): void {
    const id = slotId(code, this.shownShift());
    const s = this.session.slot(id);
    if (!s) return;
    const ctx = this.engine.ctx;
    if (ctx instanceof AudioContext && ctx.state !== 'running') void ctx.resume();
    if ((s.mode === 'toggle' || s.mode === 'hold') && this.engine.isPlaying(id)) this.engine.stop(id);
    else this.engine.start(id);
  }

  setKeyColor(code: string, color: string): void {
    if (this.session.updateSlot(slotId(code, this.shownShift()), { color })) this.changed();
  }

  async renameKey(code: string): Promise<void> {
    const id = slotId(code, this.shownShift());
    const s = this.session.slot(id);
    if (!s) return;
    const name = await this.prompts.askName(`Rename key ${this.label(code)}`, s.name);
    if (name && this.session.updateSlot(id, { name })) this.changed();
  }

  clearKey(code: string): void {
    const id = slotId(code, this.shownShift());
    const s = this.session.slot(id);
    if (!s) return;
    this.engine.stop(id);
    this.session.clearSlot(id);
    this.engine.retainOnly(this.session.usedFiles());
    this.changed();
    this.setStatus(`Removed “${s.name}” from ${this.label(code)} — Ctrl/Cmd+Z to undo.`);
  }

  async chooseFileFor(code: string): Promise<void> {
    const path = await api().pickAudioFile();
    if (path) await this.assign(code, this.shownShift(), path);
  }

  togglePanel(): void {
    this.panelOpen = !this.panelOpen;
    this.notify();
  }

  /** DEL: remove the sound from the selected key (undo with Ctrl/Cmd+Z). */
  deleteSelected(): void {
    const id = this.selectedId();
    const s = id ? this.session.slot(id) : undefined;
    if (!id || !s || !this.selected) return;
    this.engine.stop(id);
    this.session.clearSlot(id);
    this.engine.retainOnly(this.session.usedFiles());
    this.changed();
    this.setStatus(`Removed “${s.name}” from ${this.label(this.selected)} — Ctrl/Cmd+Z to undo.`);
  }

  /** Drag-and-drop: move a key's sound to another key (swaps if that key has one). Keys stay put. */
  moveSound(from: string, to: string): void {
    const shift = this.shownShift();
    const a = slotId(from, shift);
    const b = slotId(to, shift);
    this.engine.stop(a);
    this.engine.stop(b);
    if (!this.session.moveSound(from, to, shift)) return;
    if (this.selected === from) this.selected = to;
    this.changed();
    this.setStatus(`Moved the sound from ${this.label(from)} to ${this.label(to)} — Ctrl/Cmd+Z to undo.`);
  }

  async undo(): Promise<void> {
    const before = this.session.keymap.slots;
    if (!this.session.undo()) {
      this.setStatus('Nothing to undo.');
      return;
    }
    const after = this.session.keymap.slots;
    for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
      // Only stop keys the undo actually changed (snapshots are copies, so compare contents).
      if (JSON.stringify(before[id]) !== JSON.stringify(after[id])) this.engine.stop(id);
    }
    this.changed();
    this.setStatus('Undone.');
    await Promise.all([...this.session.usedFiles()].map((f) => this.loadFile(f)));
    this.notify();
  }

  panic(): void {
    this.controller.panic();
    this.setStatus('Stopped all sounds.');
  }

  private setShiftHeld(held: boolean): void {
    if (this.shiftHeld === held) return;
    this.shiftHeld = held;
    this.notify();
  }

  // ---------- derived ----------

  shownShift(): boolean {
    return this.editShift || this.shiftHeld;
  }

  selectedId(): string | null {
    return this.selected ? slotId(this.selected, this.shownShift()) : null;
  }

  selectedSlot(): SlotSettings | undefined {
    const id = this.selectedId();
    return id ? this.session.slot(id) : undefined;
  }

  label(code: string): string {
    return this.labels.get(code) ?? code;
  }

  // ---------- status ----------

  setStatus(msg: string, kind: StatusKind = 'info'): void {
    this.status = { msg, kind };
    this.notify();
  }

  // ---------- editing ----------

  select(code: string): void {
    this.selected = code;
    this.notify();
  }

  setEditShift(shift: boolean): void {
    this.editShift = shift;
    this.notify();
  }

  async assignDropped(code: string, file: File): Promise<void> {
    const path = api().pathForFile(file);
    if (!path || !isAudioPath(path)) {
      this.setStatus(`Not a supported audio file: ${file.name}`, 'error');
      return;
    }
    await this.assign(code, this.shownShift(), path);
  }

  async chooseFile(): Promise<void> {
    if (!this.selected) return;
    const path = await api().pickAudioFile();
    if (path) await this.assign(this.selected, this.shownShift(), path);
  }

  private async assign(code: string, shift: boolean, path: string): Promise<void> {
    this.engine.stop(slotId(code, shift));
    this.session.assignFile(code, shift, path);
    this.selected = code;
    this.changed();
    await this.loadFile(path);
    this.engine.retainOnly(this.session.usedFiles());
    this.notify();
  }

  updateSelected(patch: SlotPatch): void {
    const id = this.selectedId();
    if (!id) return;
    if (patch.mode) this.engine.stop(id); // switching mode mid-play could leave a hold sound stuck
    if (!this.session.updateSlot(id, patch)) return;
    this.engine.updateLive(id);
    this.changed();
  }

  setMasterVolume(percent: number): void {
    this.session.setMasterVolume(percent);
    this.engine.setMasterVolume(this.session.keymap.masterVolume);
    this.changed();
  }

  clearSelected(): void {
    const id = this.selectedId();
    if (!id) return;
    this.engine.stop(id);
    this.session.clearSlot(id);
    this.engine.retainOnly(this.session.usedFiles());
    this.changed();
  }

  togglePreview(): void {
    const id = this.selectedId();
    if (!id) return;
    if (this.engine.isPlaying(id)) this.engine.stop(id);
    else this.engine.start(id);
  }

  // ---------- audio files ----------

  private async loadFile(path: string): Promise<void> {
    if (this.engine.bufferFor(path)) {
      this.missing.delete(path);
      return;
    }
    this.loading.add(path);
    this.notify();
    try {
      await this.engine.decode(path, await api().readAudioFile(path));
      this.missing.delete(path);
    } catch (e) {
      this.missing.add(path);
      this.setStatus(`Could not load ${path}: ${errMsg(e)}`, 'error');
    } finally {
      this.loading.delete(path);
    }
  }

  private async afterBoardChange(message: string): Promise<void> {
    this.controller.panic();
    this.engine.setMasterVolume(this.session.keymap.masterVolume);
    this.missing.clear();
    const files = this.session.usedFiles();
    this.engine.retainOnly(files);
    await Promise.all([...files].map((f) => this.loadFile(f)));
    if (this.missing.size > 0) {
      this.setStatus(`${this.missing.size} sound file(s) could not be loaded (red keys): ${[...this.missing].join(', ')}`, 'error');
    } else {
      this.setStatus(`${message} ${files.size} sound(s) ready.`, 'ok');
    }
  }

  // ---------- saving ----------

  private changed(): void {
    this.notify();
    window.clearTimeout(this.autosaveTimer);
    this.autosaveTimer = window.setTimeout(() => {
      api()
        .autosave(this.session.autosavePayload())
        .catch((e) => this.setStatus(`Autosave failed: ${errMsg(e)}`, 'error'));
    }, 400);
  }

  private markSaved(src: BoardSource): void {
    this.session.markSaved(src);
    this.changed();
    this.setStatus(`Saved “${this.session.displayName()}”.`, 'ok');
  }

  private async confirmDiscard(): Promise<boolean> {
    return !this.session.dirty || this.prompts.confirm(`“${this.session.displayName()}” has unsaved changes. Discard them?`, 'Discard');
  }

  private async loadKeymap(km: Keymap, src: BoardSource): Promise<void> {
    this.session.load(km, src);
    this.selected = null;
    this.changed();
    await this.afterBoardChange(`Loaded “${this.session.displayName()}”.`);
  }

  async save(): Promise<void> {
    const src = this.session.source;
    try {
      if (src?.kind === 'file') {
        await api().saveKeymap(src.path, serializeKeymap(this.session.keymap));
        this.markSaved(src);
      } else if (src?.kind === 'board') {
        await api().saveBoard(src.name, serializeKeymap(this.session.keymap));
        this.markSaved(src);
      } else {
        await this.saveBoardAs();
      }
    } catch (e) {
      this.setStatus(`Save failed: ${errMsg(e)}`, 'error');
    }
  }

  async openFile(): Promise<void> {
    if (!(await this.confirmDiscard())) return;
    try {
      const r = await api().openKeymap();
      if (r) await this.loadKeymap(parseKeymap(r.text), { kind: 'file', path: r.path });
    } catch (e) {
      this.setStatus(`Open failed: ${errMsg(e)}`, 'error');
    }
  }

  async exportFile(): Promise<void> {
    try {
      const path = await api().saveKeymapAs(serializeKeymap(this.session.keymap));
      if (path) this.markSaved({ kind: 'file', path });
    } catch (e) {
      this.setStatus(`Export failed: ${errMsg(e)}`, 'error');
    }
  }

  // ---------- board presets ----------

  async refreshBoards(): Promise<void> {
    this.boards = await api().listBoards();
    this.notify();
  }

  async saveBoardAs(): Promise<void> {
    const initial = this.session.source?.kind === 'board' ? this.session.source.name : '';
    const raw = await this.prompts.askName('Save board as preset', initial);
    if (!raw) return;
    let name: string;
    try {
      name = boardFileName(raw).slice(0, -5);
    } catch (e) {
      this.setStatus(errMsg(e), 'error');
      return;
    }
    const isCurrent = this.session.source?.kind === 'board' && this.session.source.name === name;
    if ((await api().listBoards()).includes(name) && !isCurrent) {
      if (!(await this.prompts.confirm(`A board named “${name}” already exists. Replace it?`, 'Replace'))) return;
    }
    try {
      await api().saveBoard(name, serializeKeymap(this.session.keymap));
      this.markSaved({ kind: 'board', name });
      await this.refreshBoards();
    } catch (e) {
      this.setStatus(`Save failed: ${errMsg(e)}`, 'error');
    }
  }

  async loadBoard(name: string): Promise<void> {
    if (!name || !(await this.confirmDiscard())) return;
    try {
      await this.loadKeymap(parseKeymap(await api().loadBoard(name)), { kind: 'board', name });
    } catch (e) {
      this.setStatus(`Could not load board “${name}”: ${errMsg(e)}`, 'error');
    }
  }

  async deleteBoard(name: string): Promise<void> {
    if (!name || !(await this.prompts.confirm(`Delete board preset “${name}”? This cannot be undone.`, 'Delete'))) return;
    await api().deleteBoard(name);
    this.session.forgetSource({ kind: 'board', name });
    this.changed();
    await this.refreshBoards();
    this.setStatus(`Deleted board “${name}”.`);
  }

  // ---------- settings presets ----------

  applyPreset(name: string): void {
    const id = this.selectedId();
    const p = this.presets.find((x) => x.name === name);
    if (!id || !p || !this.session.applySettingsPreset(id, p)) return;
    this.engine.updateLive(id);
    this.changed();
    this.setStatus(`Applied preset “${p.name}”.`);
  }

  async savePreset(): Promise<string | null> {
    const s = this.selectedSlot();
    if (!s) return null;
    const name = await this.prompts.askName('Save these settings as a preset', '');
    if (!name) return null;
    if (this.presets.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      if (!(await this.prompts.confirm(`Replace preset “${name}”?`, 'Replace'))) return null;
    }
    this.presets = upsertPreset(this.presets, presetFromSlot(name, s));
    await this.persistPresets();
    return this.presets.find((p) => p.name.toLowerCase() === name.toLowerCase())?.name ?? null;
  }

  async deletePreset(name: string): Promise<void> {
    if (!name || !(await this.prompts.confirm(`Delete settings preset “${name}”?`, 'Delete'))) return;
    this.presets = this.presets.filter((p) => p.name !== name);
    await this.persistPresets();
  }

  private async persistPresets(): Promise<void> {
    try {
      await api().saveSettingsPresets(serializePresets(this.presets));
      this.setStatus('Settings presets saved.', 'ok');
    } catch (e) {
      this.setStatus(`Could not save presets: ${errMsg(e)}`, 'error');
    }
  }
}
