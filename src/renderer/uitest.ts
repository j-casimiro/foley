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

  // Stress the same thing: master changed while idle must never leak into the next sound's first moments.
  {
    let bursts = 0;
    let worst = 0;
    const runs = 40;
    for (let i = 0; i < runs; i++) {
      app.setMasterVolume(320);
      await press('KeyN');
      await sleep(30);
      app.engine.stopAll();
      await sleep(60); // old sound fully gone from the meter window
      app.setMasterVolume(100);
      await press('KeyN');
      let max = 0;
      for (let k = 0; k < 12; k++) {
        max = Math.max(max, app.engine.preLimiterPeak());
        await sleep(5);
      }
      app.engine.stopAll();
      await sleep(40);
      worst = Math.max(worst, max);
      if (max > 0.9) bursts++;
    }
    check('master change while idle never bursts on the next sound (40 tries)', bursts === 0, `${bursts} bursts, worst peak ${worst.toFixed(3)} (want 0.850)`);
  }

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

  // Drag-and-drop moves the sound to another key; the keys themselves never move.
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
  app.session.clearSlot('KeyS');
  await drag('KeyA', 'KeyS');
  check('drag: dropping A on an empty S moves the sound to S', app.session.slot('KeyS')?.file === fake && !app.session.slot('KeyA'));
  check('drag: the keys stay in place', box('KeyA') === homeA && box('KeyS') === homeS, `A ${box('KeyA')} (want ${homeA})`);
  check('drag: no "Reset layout" button any more', !document.getElementById('resetLayout'));
  app.engine.stopAll();
  await press('KeyS');
  check('drag: the moved sound plays from its new key', app.engine.isPlaying('KeyS'));
  app.engine.stopAll();
  app.session.assignFile('KeyA', false, 'C:\\test\\normal.wav');
  app.refreshAll();
  await drag('KeyA', 'KeyS');
  check('drag: dropping on a key that has a sound swaps the two', app.session.slot('KeyS')?.file === 'C:\\test\\normal.wav' && app.session.slot('KeyA')?.file === fake);
  await press('KeyZ', { ctrlKey: true });
  check('drag: Ctrl+Z undoes a move', app.session.slot('KeyA')?.file === 'C:\\test\\normal.wav' && app.session.slot('KeyS')?.file === fake);
  app.session.assignFile('KeyA', false, fake);
  app.refreshAll();
  await settle();

  // Double-click plays; Alt + key stops.
  key('KeyA')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, button: 0 }));
  await settle();
  check('double-clicking a key plays it', app.engine.isPlaying('KeyA'));
  await press('KeyA', { altKey: true });
  check('Alt + key stops that key', !app.engine.isPlaying('KeyA'));
  await press('KeyA', { altKey: true });
  check('Alt + key never starts a key', !app.engine.isPlaying('KeyA'));
  app.engine.stopAll();

  // Colours: each sound gets a colour; right-click to change it or rename the key.
  const tint = (code: string) => key(code)?.dataset.color ?? '';
  check('keys get a colour by default', /^#[0-9a-f]{6}$/.test(tint('KeyA')), tint('KeyA'));
  const openMenu = async (code: string) => {
    const r = key(code)!.getBoundingClientRect();
    key(code)!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: r.left + 5, clientY: r.top + 5 }));
    await settle();
    return document.querySelector<HTMLElement>('[role="menu"]');
  };
  const menu = await openMenu('KeyA');
  check('right-click opens the key menu', !!menu);
  const swatch = [...document.querySelectorAll<HTMLElement>('[role="menu"] [data-swatch]')].find((el) => el.dataset.swatch !== app.session.slot('KeyA')?.color);
  swatch?.click();
  await settle();
  check('key menu: picking a swatch sets the key colour', !!swatch && app.session.slot('KeyA')?.color === swatch.dataset.swatch && tint('KeyA') === swatch.dataset.swatch);
  const realAsk = app.prompts.askName;
  app.prompts.askName = async () => 'Airhorn';
  await openMenu('KeyA');
  [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) => el.textContent?.includes('Rename'))?.click();
  await sleep(100);
  app.prompts.askName = realAsk;
  check('key menu: Rename sets the name shown on the key', app.session.slot('KeyA')?.name === 'Airhorn' && !!key('KeyA')?.textContent?.includes('Airhorn'));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await settle();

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
  check('group: tiles show their group as a coloured dot', !!key('KeyG')?.querySelector('.group-dot[data-group="1"]') && !key('KeyF')?.querySelector('.group-dot'));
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
  app.presets = [{ name: 'Loud loop', mode: 'toggle', volume: 220, pan: -30, start: 0, end: null, loop: true, group: 0, kills: 0, fadeOut: false, fadeSeconds: 1 }];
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

  // ---- key panel: sliders, waveform trim, new modes ----
  const sel = () => app.session.slot('KeyQ')!;
  const dbl = (id: string) => document.getElementById(id)?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  app.updateSelected({ volume: 40, pan: -60 });
  await settle();
  dbl('volSlider');
  dbl('panSlider');
  await settle();
  check('double-click on volume resets it to 100%', sel().volume === 100, String(sel().volume));
  check('double-click on pan centres it', sel().pan === 0, String(sel().pan));
  const markAt = (id: string) => {
    const s = document.getElementById(id)?.getBoundingClientRect();
    const m = document.querySelector(`#${id} [data-mark]`)?.getBoundingClientRect();
    return s && m ? (m.left + m.width / 2 - s.left) / s.width : NaN;
  };
  check('volume slider has a mark at 100%', Math.abs(markAt('volSlider') - 1 / 3) < 0.04, markAt('volSlider').toFixed(2));
  check('pan slider has a mark in the middle', Math.abs(markAt('panSlider') - 0.5) < 0.04, markAt('panSlider').toFixed(2));
  const panFill = () => document.querySelector<HTMLElement>('#panSlider [data-slot="slider-range"]')?.getBoundingClientRect().width ?? -1;
  check('pan at centre highlights nothing', panFill() < 1, `${panFill()}px`);
  app.updateSelected({ pan: -50 });
  await settle();
  const panBox = document.getElementById('panSlider')?.getBoundingClientRect() ?? new DOMRect();
  const fillBox = document.querySelector<HTMLElement>('#panSlider [data-slot="slider-range"]')?.getBoundingClientRect() ?? new DOMRect(-1, 0, 0, 0);
  check(
    'pan highlights from the centre toward the side',
    Math.abs((fillBox.right - panBox.left) / panBox.width - 0.5) < 0.05 && Math.abs((fillBox.left - panBox.left) / panBox.width - 0.25) < 0.05,
    `${((fillBox.left - panBox.left) / panBox.width).toFixed(2)}–${((fillBox.right - panBox.left) / panBox.width).toFixed(2)}`,
  );
  app.updateSelected({ pan: 0 });

  check('Start/End number fields are gone', !document.getElementById('startNum') && !document.getElementById('endNum'));
  const wave = document.getElementById('waveform');
  check('the panel shows the waveform', !!wave);
  if (wave) {
    const r = wave.getBoundingClientRect();
    const at = (f: number) => ({ ...mouse, clientX: r.left + r.width * f, clientY: r.top + r.height / 2, pointerId: 1 });
    wave.dispatchEvent(new PointerEvent('pointerdown', at(0.995)));
    wave.dispatchEvent(new PointerEvent('pointermove', at(0.75)));
    wave.dispatchEvent(new PointerEvent('pointerup', at(0.75)));
    await settle();
    check('dragging the end handle trims the end', Math.abs((sel().end ?? 99) - 1.5) < 0.05, String(sel().end));
    wave.dispatchEvent(new PointerEvent('pointerdown', at(0.005)));
    wave.dispatchEvent(new PointerEvent('pointermove', at(0.25)));
    wave.dispatchEvent(new PointerEvent('pointerup', at(0.25)));
    await settle();
    check('dragging the start handle trims the start', Math.abs(sel().start - 0.5) < 0.05, String(sel().start));
  }

  check('mode list offers Sustain', await choose('mode', 'Sustain'));
  check('Sustain mode is set from the panel', sel().mode === 'sustain', sel().mode);
  await sleep(200); // let the mode menu finish closing, as a person would
  const pickedKills = await choose('kills', 'Group 3');
  check('autokill picker stops a chosen group', pickedKills && sel().kills === 3, `picked ${pickedKills}, kills ${sel().kills}`);
  (document.getElementById('fadeOut') as HTMLButtonElement | null)?.click();
  await settle();
  check('fade out can be switched on per key', sel().fadeOut === true);
  await type('fadeSecs', '2.5');
  check('fade out length is editable', sel().fadeSeconds === 2.5, String(sel().fadeSeconds));

  check('the app credits its author', (document.body.textContent ?? '').includes('Jehu Casimiro'));

  return { ok, details };
}
