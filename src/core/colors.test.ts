import { describe, expect, it } from 'vitest';
import { KEY_COLORS, parseColor, randomColor } from './colors';

describe('key colours', () => {
  it('has a palette of distinct hex colours', () => {
    expect(KEY_COLORS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(KEY_COLORS).size).toBe(KEY_COLORS.length);
    for (const c of KEY_COLORS) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('randomColor picks from the palette using the given random source', () => {
    expect(randomColor(() => 0)).toBe(KEY_COLORS[0]);
    expect(randomColor(() => 0.9999)).toBe(KEY_COLORS[KEY_COLORS.length - 1]);
    expect(KEY_COLORS).toContain(randomColor());
  });

  it('parseColor accepts #rrggbb (lower-cased) and rejects anything else', () => {
    expect(parseColor('#AABBCC')).toBe('#aabbcc');
    expect(parseColor('red')).toBeNull();
    expect(parseColor('#abc')).toBeNull();
    expect(parseColor(42)).toBeNull();
  });
});
