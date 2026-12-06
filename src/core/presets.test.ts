import { describe, expect, it } from 'vitest';
import { applyPreset, boardFileName, parsePresets, presetFromSlot, serializePresets, upsertPreset } from './presets';
import { defaultSlot, type SlotSettings } from './types';

const slot: SlotSettings = { ...defaultSlot('C:\\a.wav', 'a'), mode: 'toggle', volume: 180, pan: -60, start: 0.2, end: 1.5, loop: true, group: 2, kills: 3, fadeOut: true, fadeSeconds: 2.5, color: '#112233' };

describe('settings presets', () => {
  it('captures settings but not the file, name or colour', () => {
    const p = presetFromSlot('Loud left loop', slot);
    expect(p).toEqual({ name: 'Loud left loop', mode: 'toggle', volume: 180, pan: -60, start: 0.2, end: 1.5, loop: true, group: 2, kills: 3, fadeOut: true, fadeSeconds: 2.5 });
  });

  it('applies settings and keeps the target file, name and colour', () => {
    const target = defaultSlot('C:\\b.wav', 'b');
    const out = applyPreset(target, presetFromSlot('x', slot));
    expect(out).toEqual({ ...slot, file: 'C:\\b.wav', name: 'b', color: target.color });
    expect(target.volume).toBe(100); // not mutated
  });

  it('upsert replaces a preset with the same name (case-insensitive) and keeps order sorted', () => {
    let list = upsertPreset([], presetFromSlot('Beta', slot));
    list = upsertPreset(list, presetFromSlot('alpha', slot));
    list = upsertPreset(list, { ...presetFromSlot('BETA', slot), volume: 50 });
    expect(list.map((p) => p.name)).toEqual(['alpha', 'BETA']);
    expect(list[1]?.volume).toBe(50);
  });

  it('round-trips and repairs bad entries', () => {
    const list = [presetFromSlot('a', slot)];
    expect(parsePresets(serializePresets(list))).toEqual(list);

    const repaired = parsePresets(
      JSON.stringify({ version: 1, presets: [{ name: 'ok', volume: 999, mode: 'nope' }, { volume: 1 }, 'junk'] }),
    );
    expect(repaired).toEqual([{ name: 'ok', mode: 'oneshot', volume: 300, pan: 0, start: 0, end: null, loop: false, group: 0, kills: 0, fadeOut: false, fadeSeconds: 1 }]);
  });

  it('returns an empty list for unreadable files', () => {
    expect(parsePresets('{bad')).toEqual([]);
    expect(parsePresets(JSON.stringify({ version: 9 }))).toEqual([]);
  });
});

describe('boardFileName', () => {
  it('makes a safe Windows file name', () => {
    expect(boardFileName('Sunday service')).toBe('Sunday service.json');
    expect(boardFileName('Youth: night/2?')).toBe('Youth_ night_2_.json');
    expect(boardFileName('  trailing dots... ')).toBe('trailing dots.json');
  });

  it('avoids reserved device names', () => {
    expect(boardFileName('CON')).toBe('_CON.json');
    expect(boardFileName('com1')).toBe('_com1.json');
  });

  it('rejects empty names', () => {
    expect(() => boardFileName('   ')).toThrow(/name/);
    expect(() => boardFileName('...')).toThrow(/name/);
  });
});
