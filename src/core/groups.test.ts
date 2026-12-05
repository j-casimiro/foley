import { describe, expect, it } from 'vitest';
import { groupStops, MAX_GROUP } from './groups';

const slots = {
  KeyA: { group: 1 },
  KeyS: { group: 1 },
  KeyD: { group: 2 },
  KeyF: { group: 0 },
  'Shift+KeyQ': { group: 1 },
  KeyG: { group: 0 },
};

describe('exclusive groups', () => {
  it('offers at least 4 groups', () => {
    expect(MAX_GROUP).toBeGreaterThanOrEqual(4);
  });

  it('starting a key stops the other playing keys in its group, on any layer', () => {
    expect(groupStops('KeyA', slots, ['KeyS', 'KeyD', 'KeyF', 'Shift+KeyQ']).sort()).toEqual(['KeyS', 'Shift+KeyQ']);
  });

  it('leaves other groups and ungrouped keys alone', () => {
    expect(groupStops('KeyD', slots, ['KeyA', 'KeyF'])).toEqual([]);
  });

  it('ungrouped keys stop nothing, even alongside other ungrouped keys', () => {
    expect(groupStops('KeyF', slots, ['KeyG', 'KeyA'])).toEqual([]);
  });

  it('never stops the key being started (retrigger is handled separately)', () => {
    expect(groupStops('KeyA', slots, ['KeyA'])).toEqual([]);
  });

  it('ignores unknown or empty slots', () => {
    expect(groupStops('KeyZ', slots, ['KeyA'])).toEqual([]);
    expect(groupStops('KeyA', slots, ['KeyX'])).toEqual([]);
  });
});
