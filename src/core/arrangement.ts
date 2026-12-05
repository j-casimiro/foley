import { KEYBOARD, SOUND_KEYS, type KeyDef } from './keyboard-layout';

/**
 * On-screen tile arrangement: tile code -> the key position it is shown at.
 * Missing entries mean "at its own position". Only sound keys move; a moved
 * tile takes the size of the spot it lands on. Physical keys never change.
 */
export type Arrangement = Record<string, string>;

const SOUND = new Set(SOUND_KEYS);
const HOME = new Map(KEYBOARD.map((k) => [k.code, k]));

const posOf = (arr: Arrangement, code: string) => arr[code] ?? code;

function normalize(arr: Arrangement): Arrangement {
  const out: Arrangement = {};
  for (const [code, pos] of Object.entries(arr)) if (code !== pos) out[code] = pos;
  return out;
}

/** Swap where two tiles are shown. Returns the same object if nothing changes. */
export function swapTiles(arr: Arrangement, a: string, b: string): Arrangement {
  if (a === b || !SOUND.has(a) || !SOUND.has(b)) return arr;
  return normalize({ ...arr, [a]: posOf(arr, b), [b]: posOf(arr, a) });
}

/** The keyboard with each tile placed according to the arrangement. */
export function arrangedKeys(arr: Arrangement): KeyDef[] {
  return KEYBOARD.map((k) => {
    const pos = arr[k.code];
    const spot = pos ? HOME.get(pos) : undefined;
    return spot ? { ...k, row: spot.row, col: spot.col, span: spot.span, rowSpan: spot.rowSpan } : k;
  });
}

/** Accepts only a clean rearrangement of sound keys; anything else resets to the standard layout. */
export function parseArrangement(raw: unknown): Arrangement {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const arr: Arrangement = {};
  for (const [code, pos] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof pos !== 'string' || !SOUND.has(code) || !SOUND.has(pos)) return {};
    if (code !== pos) arr[code] = pos;
  }
  // Every spot a tile moved to must be vacated by a tile that moved away: a permutation.
  const from = Object.keys(arr).sort();
  const to = Object.values(arr).sort();
  if (new Set(to).size !== to.length || from.join() !== to.join()) return {};
  return arr;
}
