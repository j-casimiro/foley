import { KEYBOARD, SOUND_KEYS } from '../core/keyboard-layout';
import type { Store } from './store';

/** Drives the real window with synthetic key events and checks state + DOM. */
export async function runUiSelfTest(app: Store): Promise<{ ok: boolean; details: string[] }> {
  const details: string[] = [];
  let ok = true;
  const check = (name: string, pass: boolean, info = '') => {
    details.push(`${pass ? 'ok  ' : 'FAIL'} ui: ${name}${info ? `: ${info}` : ''}`);
    if (!pass) ok = false;
  };

  /** React renders asynchronously; give it a frame before asserting on the DOM. */
  const settle = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const key = (code: string) => document.querySelector<HTMLElement>(`.key[data-code="${code}"]`);
  const press = async (code: string, opts: KeyboardEventInit = {}, target: EventTarget = window) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, ...opts }));
    await settle();
  };
  const release = async (code: string, opts: KeyboardEventInit = {}) => {
    window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true, ...opts }));
    await settle();
  };
  /** Set a React-controlled input the way typing does (native setter + input event). */
  const type = async (id: string, value: string) => {
    const input = document.getElementById(id) as HTMLInputElement | null;
    if (!input) return false;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    return true;
  };

  // A 2-second silent stereo buffer stands in for a real file.
  const ctx = app.engine.ctx;
  const buf = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate);
  const fake = 'C:\\test\\synthetic.wav';
  app.engine.setBuffer(fake, buf);

  await settle();

  // ---- layout: full keyboard with real proportions, stretched to fill the board ----
  {
    const rect = (code: string) => key(code)!.getBoundingClientRect();
    const area = document.getElementById('keyGrid')?.getBoundingClientRect();
    const allThere = KEYBOARD.every((k) => !!key(k.code));
    check('layout: every key of a full-size keyboard is on screen', allThere, `${document.querySelectorAll('.key').length}/${KEYBOARD.length}`);
    if (allThere && area) {
      const unit = rect('KeyA').width;
      const ratio = (code: string) => rect(code).width / unit;
      check('layout: wide keys keep real proportions', ratio('Space') > 5.5 && ratio('Space') < 7 && ratio('Backspace') > 1.8 && ratio('Backspace') < 2.3, `space ${ratio('Space').toFixed(2)}x, backspace ${ratio('Backspace').toFixed(2)}x`);
      const right = Math.max(rect('NumpadSubtract').right, rect('NumpadEqual').right);
      const bottom = rect('Space').bottom;
      check(
        'layout: keys reach the keyboard edges',
        Math.abs(area.right - right) <= 4 && Math.abs(area.bottom - bottom) <= 4,
        `gaps right ${(area.right - right).toFixed(0)}px bottom ${(area.bottom - bottom).toFixed(0)}px`,
      );
      const a = rect('KeyA');
      const aspect = a.height / a.width;
      check('layout: keys are never squashed or over-stretched (h/w 0.9–1.6)', aspect >= 0.9 && aspect <= 1.6, `A is ${a.width.toFixed(0)}x${a.height.toFixed(0)} (h/w ${aspect.toFixed(2)})`);
      const box = document.getElementById('keyArea')?.getBoundingClientRect();
      if (box) {
        const fitsW = Math.abs(box.width - area.width) <= 4;
        const fitsH = Math.abs(box.height - area.height) <= 4;
        const cx = Math.abs((box.left + box.right) / 2 - (area.left + area.right) / 2);
        const cy = Math.abs((box.top + box.bottom) / 2 - (area.top + area.bottom) / 2);
        // With spare height, keys grow taller (up to 1.5x) instead of leaving it empty.
        const unitsTall = 6.15;
        const spareAspect = box.height / unitsTall / (area.width / 23);
        const wantAspect = Math.min(1.5, Math.max(1, spareAspect));
        check(
          'layout: keys grow taller to use free height (up to 1.5x)',
          Math.abs(aspect - wantAspect) <= 0.12,
          `h/w ${aspect.toFixed(2)}, want ≈ ${wantAspect.toFixed(2)}`,
        );
        check(
          'layout: keyboard is as big as fits and centered',
          (fitsW || fitsH) && area.width <= box.width + 1 && area.height <= box.height + 1 && cx <= 2 && cy <= 2,
          `space ${box.width.toFixed(0)}x${box.height.toFixed(0)}, keyboard ${area.width.toFixed(0)}x${area.height.toFixed(0)}`,
        );
      } else {
        check('layout: keyboard is as big as fits and centered', false, 'no #keyArea');
      }
      const fRowGap = rect('Digit1').top - rect('F1').bottom;
      const rowGap = rect('KeyQ').top - rect('Digit1').bottom;
      check('layout: a gap separates the F-key row', fRowGap > rowGap + 4, `F-row gap ${fRowGap.toFixed(0)}px vs ${rowGap.toFixed(0)}px`);
    }
  }

  const soundTiles = document.querySelectorAll('.key[data-kind="sound"]').length;
  check(`renders ${SOUND_KEYS.length} sound keys`, soundTiles === SOUND_KEYS.length, `${soundTiles}`);

  app.session.assignFile('KeyA', false, fake);
  app.refreshAll();
  await settle();
  check('assigned key shows its name', key('KeyA')?.querySelector('.name')?.textContent === 'synthetic');

  await press('KeyA');
  check('oneshot: key press plays', app.engine.isPlaying('KeyA'));
  check('playing key is highlighted', !!key('KeyA')?.classList.contains('playing'));

  await press('Escape');
  check('Escape stops everything', !app.engine.isPlaying('KeyA') && !key('KeyA')?.classList.contains('playing'));

  app.session.assignFile('KeyB', true, fake);
  app.session.updateSlot('Shift+KeyB', { mode: 'toggle' });
  await press('KeyB', { shiftKey: true });
  await release('KeyB', { shiftKey: true });
  check('Shift layer: Shift+B starts Shift slot', app.engine.isPlaying('Shift+KeyB'));
  await press('KeyB');
  check('Shift layer: plain B is a different (empty) slot', app.engine.isPlaying('Shift+KeyB'));
  await press('KeyB', { shiftKey: true });
  check('toggle: second press stops', !app.engine.isPlaying('Shift+KeyB'));

  app.session.assignFile('KeyC', false, fake);
  app.session.updateSlot('KeyC', { mode: 'hold' });
  await press('KeyC');
  check('hold: plays while held', app.engine.isPlaying('KeyC'));
  window.dispatchEvent(new Event('blur'));
  await settle();
  check('hold: losing window focus stops held sounds', !app.engine.isPlaying('KeyC'));

  const input = document.createElement('input');
  input.type = 'text';
  document.body.append(input);
  await press('KeyA', {}, input);
  check('typing in a text field does not trigger sounds', !app.engine.isPlaying('KeyA'));
  input.remove();

  // ---- mouse ----
  const pointer = (code: string, type: 'pointerdown' | 'pointerup', opts: PointerEventInit = {}) =>
    key(code)?.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, ...opts }));

  app.engine.stopAll();
  let starts = 0;
  const realStart = app.engine.start.bind(app.engine);
  app.engine.start = (id: string) => {
    starts++;
    realStart(id);
  };

  // Clicking a pad selects it for editing; it never plays.
  pointer('KeyC', 'pointerdown');
  check('mouse: pointer-down selects the pad at once (before release/render)', app.selected === 'KeyC');
  pointer('KeyC', 'pointerup');
  for (let i = 0; i < 10; i++) {
    pointer('KeyA', 'pointerdown');
    pointer('KeyA', 'pointerup');
  }
  pointer('KeyB', 'pointerdown', { shiftKey: true });
  pointer('KeyB', 'pointerup');
  check('mouse: clicking pads (incl. rapid and Shift+click) never plays a sound', starts === 0 && !app.engine.isPlaying('KeyA'), `${starts} starts`);
  app.engine.start = realStart;

  pointer('KeyA', 'pointerdown');
  pointer('KeyA', 'pointerup');
  await settle();
  const title = document.getElementById('panelTitle')?.textContent ?? '';
  check('clicking a key opens it in the panel', title.includes('A'), title);

  (document.getElementById('preview') as HTMLButtonElement | null)?.click();
  check('panel Play button previews the selected key', app.engine.isPlaying('KeyA'));
  (document.getElementById('preview') as HTMLButtonElement | null)?.click();
  check('panel Play button stops it again', !app.engine.isPlaying('KeyA'));

  await type('volNum', '250');
  check('panel volume edits the slot', app.session.slot('KeyA')?.volume === 250);

  await type('masterNum', '320');
  check('master volume edits the board', app.session.keymap.masterVolume === 320);

  check('unsaved changes are flagged in the title', document.title.includes('•'), document.title);

  app.engine.stopAll();

  // A loud but normal sound at 100% must NOT light the LIMIT indicator.
  const normal = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) normal.getChannelData(ch).fill(0.85);
  app.engine.setBuffer('C:\\test\\normal.wav', normal);
  app.session.assignFile('KeyN', false, 'C:\\test\\normal.wav');
  app.setMasterVolume(100);
  // Master changed between sounds must apply to the very next press (no burst at the old 320%).
  await press('KeyN');
  await sleep(300);
  check('master turned down between sounds applies at once (no burst, LIMIT stays off)', !document.getElementById('limitLight')?.classList.contains('on'), `pre-limiter peak ${app.engine.preLimiterPeak().toFixed(3)}`);
  app.engine.stopAll();
  app.setMasterVolume(320);
  await sleep(500);

  // Loud sound (0.9 x 300% x 320% master) must light the LIMIT indicator.
  const loud = ctx.createBuffer(2, ctx.sampleRate * 2, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) loud.getChannelData(ch).fill(0.9);
  app.engine.setBuffer('C:\\test\\loud.wav', loud);
  app.session.assignFile('KeyL', false, 'C:\\test\\loud.wav');
  app.session.updateSlot('KeyL', { volume: 300 });
  await press('KeyL');
  await sleep(300);
  check('LIMIT light comes on for a sound that exceeds the limiter', !!document.getElementById('limitLight')?.classList.contains('on'));
  app.engine.stopAll();

  await sleep(600);
  check(
    'LIMIT light is off when nothing is playing',
    !document.getElementById('limitLight')?.classList.contains('on'),
    `pre-limiter peak ${app.engine.preLimiterPeak().toFixed(3)}`,
  );

  // ---- full keyboard, DEL, undo, drag-and-drop, panel ----
  app.engine.stopAll();
  app.session.assignFile('Numpad7', false, fake);
  await press('Numpad7');
  check('numpad keys play sounds', app.engine.isPlaying('Numpad7'));
  app.session.assignFile('Insert', false, fake);
  await press('Help');
  check('Mac "Help" key plays the Insert slot', app.engine.isPlaying('Insert'));

  pointer('Escape', 'pointerdown');
  pointer('Escape', 'pointerup');
  check('clicking the esc tile stops everything', !app.engine.isPlaying('Numpad7') && !app.engine.isPlaying('Insert'));

  pointer('ShiftLeft', 'pointerdown');
  pointer('ShiftLeft', 'pointerup');
  await settle();
  const shiftOn = app.shownShift();
  pointer('ShiftRight', 'pointerdown');
  pointer('ShiftRight', 'pointerup');
  await settle();
  check('clicking a Shift tile flips the Shift layer view', shiftOn && !app.shownShift());

  // DEL clears the selected key; Ctrl/Cmd+Z brings it back.
  pointer('KeyA', 'pointerdown');
  pointer('KeyA', 'pointerup');
  await press('Delete');
  check('DEL removes the sound from the selected key', !app.session.slot('KeyA') && !key('KeyA')?.classList.contains('assigned'));
  await press('KeyZ', { ctrlKey: true });
  check('Ctrl+Z undoes the delete', app.session.slot('KeyA')?.file === fake);
  const field = document.createElement('input');
  field.type = 'text';
  document.body.append(field);
  await press('Delete', {}, field);
  check('DEL while typing in a field does not delete the sound', !!app.session.slot('KeyA'));
  field.remove();

  // Drag-and-drop rearranges tiles on screen; each key keeps its sound and physical key.
  const drag = async (from: string, to: string) => {
    const dt = new DataTransfer();
    key(from)?.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
    key(to)?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    key(to)?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    key(from)?.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
    await settle();
  };
  const box = (code: string) => {
    const r = key(code)!.getBoundingClientRect();
    return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}`;
  };
  const homeA = box('KeyA');
  const homeS = box('KeyS');
  await drag('KeyA', 'KeyS');
  check('dragging tile A onto S swaps their places on screen', box('KeyA') === homeS && box('KeyS') === homeA, `A ${box('KeyA')} (want ${homeS})`);
  check('the sound stays on its key after a tile swap', app.session.slot('KeyA')?.file === fake && !app.session.slot('KeyS'));
  app.engine.stopAll();
  await press('KeyA');
  check('the physical key still plays its own sound after a swap', app.engine.isPlaying('KeyA'));
  app.engine.stopAll();
  await press('KeyZ', { ctrlKey: true });
  check('Ctrl+Z undoes a tile swap', box('KeyA') === homeA);
  await drag('KeyA', 'KeyS');
  (document.getElementById('resetLayout') as HTMLButtonElement | null)?.click();
  await settle();
  check('Reset layout restores the standard keyboard', box('KeyA') === homeA && box('KeyS') === homeS);

  // Exclusive groups: starting a key stops the others in its group.
  for (const c of ['KeyG', 'KeyH', 'KeyJ']) app.session.assignFile(c, false, fake);
  app.session.updateSlot('KeyG', { group: 1 });
  app.session.updateSlot('KeyH', { group: 1 });
  app.session.updateSlot('KeyJ', { group: 2 });
  app.refreshAll();
  await settle();
  await press('KeyG');
  await press('KeyH');
  check('group: starting H (group 1) stops G (group 1)', !app.engine.isPlaying('KeyG') && app.engine.isPlaying('KeyH'));
  await press('KeyJ');
  check('group: a different group keeps playing', app.engine.isPlaying('KeyH') && app.engine.isPlaying('KeyJ'));
  check('group: tiles show their group', key('KeyG')?.querySelector('.group-badge')?.textContent === 'G1');
  app.engine.stopAll();

  // Hiding the side panel gives the keyboard the full width.
  const gridWidth = () => document.getElementById('keyGrid')?.getBoundingClientRect().width ?? 0;
  const before = gridWidth();
  (document.getElementById('togglePanel') as HTMLButtonElement | null)?.click();
  await settle();
  const wide = gridWidth();
  (document.getElementById('togglePanel') as HTMLButtonElement | null)?.click();
  await settle();
  check('hiding the side panel widens the keyboard', wide > before + 200 && Math.abs(gridWidth() - before) < 2, `${before.toFixed(0)} → ${wide.toFixed(0)} → ${gridWidth().toFixed(0)}px`);

  // ---- presets through the real controls ----
  const mouse = { bubbles: true, button: 0, isPrimary: true, pointerType: 'mouse' } as const;
  /** Open a shadcn/Radix select and pick the option with this text. */
  const choose = async (triggerId: string, text: string) => {
    const trigger = document.getElementById(triggerId);
    if (!trigger) return false;
    trigger.dispatchEvent(new PointerEvent('pointerdown', { ...mouse, clientX: 1, clientY: 1 }));
    await settle();
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((o) => o.textContent?.startsWith(text));
    if (!option) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await settle();
      return false;
    }
    option.dispatchEvent(new PointerEvent('pointerdown', { ...mouse, clientX: 400, clientY: 400 }));
    option.dispatchEvent(new PointerEvent('pointerup', { ...mouse, clientX: 400, clientY: 400 }));
    option.click();
    await settle();
    return true;
  };
  const clickButton = async (id: string) => {
    const b = document.getElementById(id) as HTMLButtonElement | null;
    if (!b || b.disabled) return false;
    b.click();
    await sleep(150);
    return true;
  };
  const waitFor = async (cond: () => boolean, ms = 2000) => {
    for (let t = 0; t < ms && !cond(); t += 50) await sleep(50);
    return cond();
  };

  // Two saved boards; we're on "Alpha" and want to load "Beta".
  const board = (code: string) => JSON.stringify({ version: 1, masterVolume: 100, slots: { [code]: { file: fake, name: code } } });
  await window.soundboard.saveBoard('Alpha', board('KeyQ'));
  await window.soundboard.saveBoard('Beta', board('KeyW'));
  app.session.markSaved(null);
  await app.refreshBoards();
  await settle();
  const pickerText = () => document.getElementById('boardSelect')?.textContent ?? '';
  check('board picker shows no saved board while on an unsaved board', !pickerText().includes('Alpha') && !pickerText().includes('Beta'), `picker shows "${pickerText()}"`);
  await app.loadBoard('Alpha');
  await settle();
  check('board preset: loading "Alpha" works', app.session.displayName() === 'Alpha' && !!app.session.slot('KeyQ'));

  const picked = await choose('boardSelect', 'Beta');
  await settle();
  const shown = document.getElementById('boardSelect')?.textContent ?? '';
  check('board preset: picking "Beta" in the list keeps it selected', picked && shown.includes('Beta'), `list shows "${shown}"`);
  await clickButton('boardLoad');
  await waitFor(() => app.session.displayName() === 'Beta');
  check('board preset: Load opens the picked board', app.session.displayName() === 'Beta' && !!app.session.slot('KeyW'), app.session.displayName());

  // With unsaved changes, Load asks first; confirming must still load.
  app.session.setMasterVolume(42);
  app.refreshAll();
  await choose('boardSelect', 'Alpha');
  await clickButton('boardLoad');
  const discard = await waitFor(() => !!document.querySelector('[role="alertdialog"]'));
  const confirmBtn = [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')].find((b) => b.textContent === 'Discard');
  confirmBtn?.click();
  await waitFor(() => app.session.displayName() === 'Alpha');
  await waitFor(() => !document.querySelector('[role="alertdialog"]'));
  check('board preset: Load with unsaved changes asks, then loads', discard && app.session.displayName() === 'Alpha', app.session.displayName());

  // Settings preset: pick it and apply to the selected key.
  app.presets = [{ name: 'Loud loop', mode: 'toggle', volume: 220, pan: -30, start: 0, end: null, loop: true, group: 0 }];
  pointer('KeyQ', 'pointerdown');
  pointer('KeyQ', 'pointerup');
  app.engine.stopAll();
  app.refreshAll();
  await settle();
  await choose('presetSelect', 'Loud loop');
  await clickButton('presetApply');
  await choose('group', 'Group 4');
  check('panel: group picker sets the key group', app.session.slot('KeyQ')?.group === 4, String(app.session.slot('KeyQ')?.group));
  check('settings preset: Apply copies settings to the key', app.session.slot('KeyQ')?.volume === 220 && app.session.slot('KeyQ')?.loop === true, JSON.stringify(app.session.slot('KeyQ')));

  return { ok, details };
}
