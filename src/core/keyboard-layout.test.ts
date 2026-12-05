import { describe, expect, it } from 'vitest';
import { GRID_COLS, GRID_ROWS, KEYBOARD, MAIN_BLOCK_COLS, normalizeCode, SOUND_KEYS, UNIT } from './keyboard-layout';

const byCode = (code: string) => KEYBOARD.find((k) => k.code === code);

describe('full keyboard layout', () => {
  it('has unique codes', () => {
    const codes = KEYBOARD.map((k) => k.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('keeps every key inside the grid without overlaps', () => {
    const used = new Set<string>();
    for (const k of KEYBOARD) {
      expect(k.col).toBeGreaterThanOrEqual(0);
      expect(k.col + k.span).toBeLessThanOrEqual(GRID_COLS);
      expect(k.row + k.rowSpan).toBeLessThanOrEqual(GRID_ROWS);
      for (let r = k.row; r < k.row + k.rowSpan; r++) {
        for (let c = k.col; c < k.col + k.span; c++) {
          const cell = `${r}:${c}`;
          expect(used.has(cell), `${k.code} overlaps at ${cell}`).toBe(false);
          used.add(cell);
        }
      }
    }
  });

  it('makes every main-block row exactly 15 keys wide', () => {
    for (let r = 0; r < GRID_ROWS; r++) {
      const width = KEYBOARD.filter((k) => k.row === r && k.col < MAIN_BLOCK_COLS).reduce((w, k) => w + k.span, 0);
      expect(width, `row ${r}`).toBe(15 * UNIT);
    }
  });

  it('uses real proportions for wide keys', () => {
    expect(byCode('Space')?.span).toBe(6.25 * UNIT);
    expect(byCode('Backspace')?.span).toBe(2 * UNIT);
    expect(byCode('Enter')?.span).toBe(2.25 * UNIT);
    expect(byCode('KeyA')?.span).toBe(UNIT);
    expect(byCode('NumpadAdd')?.rowSpan).toBe(2);
    expect(byCode('Numpad0')?.span).toBe(2 * UNIT);
  });

  it('includes every key from a full-size keyboard', () => {
    const expected = [
      ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((c) => `Key${c}`),
      ...'0123456789'.split('').map((d) => `Digit${d}`),
      ...Array.from({ length: 12 }, (_, i) => `F${i + 1}`),
      'Backquote', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash',
      'Space', 'Backspace', 'Enter', 'Tab', 'CapsLock',
      'Insert', 'Home', 'PageUp', 'End', 'PageDown',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'NumLock', 'NumpadDivide', 'NumpadMultiply', 'NumpadSubtract', 'NumpadAdd', 'NumpadEnter', 'NumpadDecimal', 'NumpadEqual',
      ...'0123456789'.split('').map((d) => `Numpad${d}`),
    ];
    for (const code of expected) expect(byCode(code)?.kind, code).toBe('sound');
    expect(SOUND_KEYS).toHaveLength(expected.length);
  });

  it('reserves the keys that already have a job', () => {
    expect(byCode('Escape')?.kind).toBe('panic');
    expect(byCode('Delete')?.kind).toBe('delete');
    expect(byCode('ShiftLeft')?.kind).toBe('layer');
    expect(byCode('ShiftRight')?.kind).toBe('layer');
    for (const code of ['ControlLeft', 'ControlRight', 'AltLeft', 'MetaLeft', 'MetaRight', 'Fn']) {
      expect(byCode(code)?.kind, code).toBe('reserved');
    }
  });

  it('maps the Mac "Help" code to Insert', () => {
    expect(normalizeCode('Help')).toBe('Insert');
    expect(normalizeCode('KeyA')).toBe('KeyA');
  });
});
