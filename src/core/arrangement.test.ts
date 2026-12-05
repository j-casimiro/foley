import { describe, expect, it } from 'vitest';
import { arrangedKeys, parseArrangement, swapTiles } from './arrangement';
import { KEYBOARD, SOUND_KEYS, UNIT } from './keyboard-layout';

const home = (code: string) => KEYBOARD.find((k) => k.code === code)!;
const placed = (arr: Record<string, string>, code: string) => arrangedKeys(arr).find((k) => k.code === code)!;
const geom = (k: { row: number; col: number; span: number; rowSpan: number }) => [k.row, k.col, k.span, k.rowSpan];

describe('tile arrangement', () => {
  it('with no changes, tiles sit at their keyboard positions', () => {
    expect(arrangedKeys({})).toEqual(KEYBOARD);
  });

  it('swapping two tiles trades their places (the key codes stay the same)', () => {
    const arr = swapTiles({}, 'KeyA', 'KeyS');
    expect(arr).toEqual({ KeyA: 'KeyS', KeyS: 'KeyA' });
    expect(geom(placed(arr, 'KeyA'))).toEqual(geom(home('KeyS')));
    expect(geom(placed(arr, 'KeyS'))).toEqual(geom(home('KeyA')));
  });

  it('swapping back returns to the standard layout', () => {
    expect(swapTiles(swapTiles({}, 'KeyA', 'KeyS'), 'KeyS', 'KeyA')).toEqual({});
  });

  it('chains swaps by current position', () => {
    let arr = swapTiles({}, 'KeyA', 'KeyS'); // A at S, S at A
    arr = swapTiles(arr, 'KeyA', 'KeyD'); //    A at D, D at S
    expect(geom(placed(arr, 'KeyA'))).toEqual(geom(home('KeyD')));
    expect(geom(placed(arr, 'KeyD'))).toEqual(geom(home('KeyS')));
    expect(geom(placed(arr, 'KeyS'))).toEqual(geom(home('KeyA')));
  });

  it('a tile takes the size of the spot it moves to', () => {
    const arr = swapTiles({}, 'Space', 'KeyA');
    expect(placed(arr, 'Space').span).toBe(UNIT);
    expect(placed(arr, 'KeyA').span).toBe(6.25 * UNIT);
  });

  it('special keys (esc, shift, delete, modifiers) cannot be moved', () => {
    expect(swapTiles({}, 'Escape', 'KeyA')).toEqual({});
    expect(swapTiles({}, 'KeyA', 'ShiftLeft')).toEqual({});
  });

  it('keeps every position used exactly once after many swaps', () => {
    let arr: Record<string, string> = {};
    for (let i = 0; i < 200; i++) {
      const a = SOUND_KEYS[(i * 7) % SOUND_KEYS.length]!;
      const b = SOUND_KEYS[(i * 13 + 5) % SOUND_KEYS.length]!;
      arr = swapTiles(arr, a, b);
    }
    const cells = arrangedKeys(arr).map((k) => `${k.row}:${k.col}`);
    expect(new Set(cells).size).toBe(KEYBOARD.length);
  });

  describe('parseArrangement', () => {
    it('accepts a valid arrangement and drops identity entries', () => {
      expect(parseArrangement({ KeyA: 'KeyS', KeyS: 'KeyA', KeyD: 'KeyD' })).toEqual({ KeyA: 'KeyS', KeyS: 'KeyA' });
    });

    it('resets anything that is not a clean swap of sound keys', () => {
      expect(parseArrangement({ KeyA: 'KeyS' })).toEqual({}); // two tiles on one spot
      expect(parseArrangement({ KeyA: 'Nope', Nope: 'KeyA' })).toEqual({});
      expect(parseArrangement({ KeyA: 'Escape', Escape: 'KeyA' })).toEqual({});
      expect(parseArrangement('junk')).toEqual({});
      expect(parseArrangement(undefined)).toEqual({});
    });
  });
});
