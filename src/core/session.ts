import { swapTiles } from './arrangement';
import { clampGroup } from './groups';
import { parseKeymap, serializeKeymap } from './keymap';
import { clamp } from './levels';
import { applyPreset, type SlotPreset } from './presets';
import { defaultSlot, emptyKeymap, KEY_MODES, MAX_FILE_VOLUME, MAX_MASTER_VOLUME, slotId, type Keymap, type SlotSettings } from './types';

export type BoardSource = { kind: 'file'; path: string } | { kind: 'board'; name: string } | null;

export type SlotPatch = Partial<Omit<SlotSettings, 'file'>>;

function fileName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function stem(path: string): string {
  const name = fileName(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function sameSource(a: BoardSource, b: BoardSource): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  return a.kind === 'board' ? a.name === (b as { name: string }).name : a.path === (b as { path: string }).path;
}

function parseSource(v: unknown): BoardSource {
  if (typeof v !== 'object' || v === null) return null;
  const r = v as Record<string, unknown>;
  if (r.kind === 'board' && typeof r.name === 'string') return { kind: 'board', name: r.name };
  if (r.kind === 'file' && typeof r.path === 'string') return { kind: 'file', path: r.path };
  return null;
}

/**
 * The board being edited: keymap plus where it was loaded from and whether it
 * has unsaved changes. Pure state, no DOM or audio, so it is unit-tested.
 */
export class BoardSession {
  keymap: Keymap = emptyKeymap();
  source: BoardSource = null;
  dirty = false;
  /** Snapshots taken before structural edits (assign, clear, move, copy), newest last. */
  private history: Pick<Keymap, 'slots' | 'arrangement'>[] = [];
  private static readonly MAX_UNDO = 50;

  private remember(): void {
    this.history.push(structuredClone({ slots: this.keymap.slots, arrangement: this.keymap.arrangement }));
    if (this.history.length > BoardSession.MAX_UNDO) this.history.shift();
  }

  /** Revert the last assign/clear/move/copy. Returns false when there is nothing to undo. */
  undo(): boolean {
    const prev = this.history.pop();
    if (!prev) return false;
    this.keymap.slots = prev.slots;
    this.keymap.arrangement = prev.arrangement;
    this.dirty = true;
    return true;
  }

  /** Drag-and-drop on the board: swap where two tiles are shown (sounds stay on their keys). */
  swapTiles(a: string, b: string): boolean {
    const next = swapTiles(this.keymap.arrangement, a, b);
    if (next === this.keymap.arrangement) return false;
    this.remember();
    this.keymap.arrangement = next;
    this.dirty = true;
    return true;
  }

  resetArrangement(): void {
    if (Object.keys(this.keymap.arrangement).length === 0) return;
    this.remember();
    this.keymap.arrangement = {};
    this.dirty = true;
  }

  slot(id: string): SlotSettings | undefined {
    return this.keymap.slots[id];
  }

  displayName(): string {
    if (!this.source) return 'Untitled board';
    return this.source.kind === 'board' ? this.source.name : fileName(this.source.path);
  }

  /** Put a sound file on a key. Replacing keeps the key's settings but resets the trim. */
  assignFile(code: string, shift: boolean, path: string): string {
    const id = slotId(code, shift);
    this.remember();
    const prev = this.keymap.slots[id];
    const fresh = defaultSlot(path, stem(path));
    this.keymap.slots[id] = prev ? { ...prev, file: path, name: fresh.name, start: 0, end: null } : fresh;
    this.dirty = true;
    return id;
  }

  /** Edit a slot's settings (values are clamped; NaN means "leave as is"). Returns false for empty slots. */
  updateSlot(id: string, patch: SlotPatch): boolean {
    const cur = this.keymap.slots[id];
    if (!cur) return false;
    const next = { ...cur };

    if (typeof patch.name === 'string' && patch.name.trim() !== '') next.name = patch.name.trim();
    if (patch.mode && KEY_MODES.includes(patch.mode)) next.mode = patch.mode;
    if (finite(patch.volume)) next.volume = clamp(patch.volume, 0, MAX_FILE_VOLUME);
    if (finite(patch.pan)) next.pan = clamp(patch.pan, -100, 100);
    if (finite(patch.start)) next.start = Math.max(0, patch.start);
    if (patch.end === null) next.end = null;
    else if (finite(patch.end)) next.end = Math.max(0, patch.end);
    if (typeof patch.loop === 'boolean') next.loop = patch.loop;
    if (finite(patch.group)) next.group = clampGroup(patch.group);

    this.keymap.slots[id] = next;
    this.dirty = true;
    return true;
  }

  clearSlot(id: string): void {
    if (!(id in this.keymap.slots)) return;
    this.remember();
    delete this.keymap.slots[id];
    this.dirty = true;
  }

  setMasterVolume(percent: number): void {
    if (!Number.isFinite(percent)) return;
    this.keymap.masterVolume = clamp(percent, 0, MAX_MASTER_VOLUME);
    this.dirty = true;
  }

  applySettingsPreset(id: string, preset: SlotPreset): boolean {
    const cur = this.keymap.slots[id];
    if (!cur) return false;
    this.keymap.slots[id] = applyPreset(cur, preset);
    this.dirty = true;
    return true;
  }

  usedFiles(): Set<string> {
    return new Set(Object.values(this.keymap.slots).map((s) => s.file));
  }

  load(keymap: Keymap, source: BoardSource): void {
    this.keymap = structuredClone(keymap);
    this.source = source;
    this.dirty = false;
    this.history = [];
  }

  markSaved(source: BoardSource): void {
    this.source = source;
    this.dirty = false;
  }

  /** The board's backing file/preset was deleted: keep the content, but it's unsaved now. */
  forgetSource(source: BoardSource): void {
    if (!sameSource(this.source, source)) return;
    this.source = null;
    this.dirty = true;
  }

  /** A normal keymap file with an extra `session` block (ignored by parseKeymap). */
  autosavePayload(): string {
    const doc = { ...JSON.parse(serializeKeymap(this.keymap)), session: { source: this.source, dirty: this.dirty } };
    return JSON.stringify(doc, null, 2);
  }

  /** Throws if the text isn't a readable keymap. */
  restoreAutosave(text: string): void {
    const keymap = parseKeymap(text);
    const session = (JSON.parse(text) as { session?: { source?: unknown; dirty?: unknown } }).session;
    this.keymap = keymap;
    this.history = [];
    this.source = parseSource(session?.source);
    this.dirty = session?.dirty === true;
  }
}
