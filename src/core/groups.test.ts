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

  describe('autokill (stop another group when played)', () => {
    const k = {
      Kill: { group: 0, kills: 2 },
      Member: { group: 2, kills: 2 },
      KeyD: { group: 2 },
      KeyE: { group: 2 },
      KeyA: { group: 1 },
    };

    it('stops every playing key in the killed group, without joining it', () => {
      expect(groupStops('Kill', k, ['KeyD', 'KeyE', 'KeyA']).sort()).toEqual(['KeyD', 'KeyE']);
    });

    it('a key that kills its own group still never stops itself', () => {
      expect(groupStops('Member', k, ['Member', 'KeyD']).sort()).toEqual(['KeyD']);
    });
  });
});
