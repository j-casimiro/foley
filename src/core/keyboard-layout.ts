/**
 * Full-size keyboard (modelled on a Logitech MX Keys): main block, nav cluster,
 * arrows and numpad. Positions are in eighths of a key so widths like 1.125
 * (F-keys) and 2.25 (Enter) are exact. The UI stretches this grid to fill the board.
 */

/** sound: can hold a sound · panic: STOP ALL · layer: Shift layer · delete: clears the selected key · reserved: not usable */
export type KeyKind = 'sound' | 'panic' | 'layer' | 'delete' | 'reserved';

export interface KeyDef {
  code: string;
  label: string;
  kind: KeyKind;
  row: number;
  /** Start column, in eighths of a key. */
  col: number;
  /** Width, in eighths of a key. */
  span: number;
  rowSpan: number;
}

/** One key width in grid columns. */
export const UNIT = 8;
export const MAIN_BLOCK_COLS = 15 * UNIT;
const NAV_COL = MAIN_BLOCK_COLS + UNIT / 2;
const NUM_COL = NAV_COL + 3 * UNIT + UNIT / 2;
export const GRID_COLS = NUM_COL + 4 * UNIT;
export const GRID_ROWS = 6;

type Spec = [code: string, label: string, width?: number, kind?: KeyKind];

const keys: KeyDef[] = [];

/** Lay keys left to right from `startCol`; widths are in key units. */
function row(r: number, startCol: number, specs: Spec[], rowSpan = 1): void {
  let col = startCol;
  for (const [code, label, width = 1, kind = 'sound'] of specs) {
    const span = Math.round(width * UNIT);
    keys.push({ code, label, kind, row: r, col, span, rowSpan });
    col += span;
  }
}
const at = (r: number, col: number, spec: Spec, rowSpan = 1) => row(r, col, [spec], rowSpan);
const letters = (s: string): Spec[] => s.split('').map((c) => [`Key${c}`, c]);
const digits = (s: string, prefix: string): Spec[] => s.split('').map((d) => [`${prefix}${d}`, d]);

// Row 0: esc + function keys
row(0, 0, [['Escape', 'esc', 1.5, 'panic'], ...Array.from({ length: 12 }, (_, i): Spec => [`F${i + 1}`, `F${i + 1}`, 1.125])]);

// Row 1: number row
row(1, 0, [['Backquote', '`'], ...digits('1234567890', 'Digit'), ['Minus', '-'], ['Equal', '='], ['Backspace', 'backspace', 2]]);
row(1, NAV_COL, [['Insert', 'insert'], ['Home', 'home'], ['PageUp', 'pg up']]);
row(1, NUM_COL, [['NumLock', 'clear'], ['NumpadDivide', '/'], ['NumpadMultiply', '*'], ['NumpadSubtract', '−']]);

// Row 2: QWERTY row
row(2, 0, [['Tab', 'tab', 1.5], ...letters('QWERTYUIOP'), ['BracketLeft', '['], ['BracketRight', ']'], ['Backslash', '\\', 1.5]]);
row(2, NAV_COL, [['Delete', 'del', 1, 'delete'], ['End', 'end'], ['PageDown', 'pg dn']]);
row(2, NUM_COL, digits('789', 'Numpad'));
at(2, NUM_COL + 3 * UNIT, ['NumpadAdd', '+'], 2);

// Row 3: home row
row(3, 0, [['CapsLock', 'caps lock', 1.75], ...letters('ASDFGHJKL'), ['Semicolon', ';'], ['Quote', "'"], ['Enter', 'enter', 2.25]]);
row(3, NUM_COL, digits('456', 'Numpad'));

// Row 4: shift row
row(4, 0, [
  ['ShiftLeft', 'shift', 2.25, 'layer'],
  ...letters('ZXCVBNM'),
  ['Comma', ','],
  ['Period', '.'],
  ['Slash', '/'],
  ['ShiftRight', 'shift', 2.75, 'layer'],
]);
at(4, NAV_COL + UNIT, ['ArrowUp', '▲']);
row(4, NUM_COL, [...digits('123', 'Numpad'), ['NumpadEnter', 'enter']]);

// Row 5: bottom row (as on the MX Keys)
row(5, 0, [
  ['ControlLeft', 'ctrl', 1.25, 'reserved'],
  ['AltLeft', 'opt / start', 1.25, 'reserved'],
  ['MetaLeft', 'cmd / alt', 1.25, 'reserved'],
  ['Space', 'space', 6.25],
  ['MetaRight', 'cmd / alt', 1.5, 'reserved'],
  ['Fn', 'fn', 1.75, 'reserved'],
  ['ControlRight', 'opt / ctrl', 1.75, 'reserved'],
]);
row(5, NAV_COL, [['ArrowLeft', '◀'], ['ArrowDown', '▼'], ['ArrowRight', '▶']]);
row(5, NUM_COL, [['Numpad0', '0', 2], ['NumpadDecimal', '.'], ['NumpadEqual', '=']]);

export const KEYBOARD: readonly KeyDef[] = keys;

/** Codes that can hold a sound. */
export const SOUND_KEYS: readonly string[] = keys.filter((k) => k.kind === 'sound').map((k) => k.code);

const ALIASES: Record<string, string> = {
  // macOS reports the Insert key of PC-style keyboards as "Help".
  Help: 'Insert',
};

export function normalizeCode(code: string): string {
  return ALIASES[code] ?? code;
}
