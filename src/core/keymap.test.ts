import { describe, expect, it } from 'vitest';
import { parseKeymap, serializeKeymap } from './keymap';
import { KEY_COLORS } from './colors';
import { MAX_GROUP } from './groups';
import { defaultSlot, emptyKeymap, type Keymap } from './types';

describe('keymap JSON', () => {
  it('round-trips through serialize/parse', () => {
    const km: Keymap = emptyKeymap();
    km.masterVolume = 250;
    km.slots.KeyA = { ...defaultSlot('C:\\sfx\\horn.wav', 'horn'), mode: 'hold', volume: 150, pan: -40, start: 0.5, end: 2, loop: true };
    km.slots['Shift+KeyA'] = { ...defaultSlot('C:\\sfx\\bell.mp3', 'bell'), group: 3, mode: 'sustain', kills: 2, fadeOut: true, fadeSeconds: 1.5, color: '#00ff88' };
    expect(parseKeymap(serializeKeymap(km))).toEqual(km);
  });

  it('rejects invalid JSON and wrong versions', () => {
    expect(() => parseKeymap('{nope')).toThrow(/JSON/);
    expect(() => parseKeymap(JSON.stringify({ version: 2, slots: {} }))).toThrow(/version/);
  });

  it('clamps out-of-range numbers instead of rejecting', () => {
    const km = parseKeymap(
      JSON.stringify({
        version: 1,
        masterVolume: 9000,
        slots: { KeyB: { file: 'a.wav', volume: 999, pan: -500, start: -1, end: 3 } },
      }),
    );
    expect(km.masterVolume).toBe(500);
    expect(km.slots.KeyB).toMatchObject({ volume: 300, pan: -100, start: 0, end: 3, mode: 'oneshot', loop: false, name: 'a.wav' });
  });

  it('drops slots with a bad id, a missing file or an unknown mode', () => {
    const km = parseKeymap(
      JSON.stringify({
        version: 1,
        slots: {
          'bad id!': { file: 'a.wav' },
          KeyC: { name: 'no file' },
          KeyD: { file: 'd.wav', mode: 'explode' },
          KeyE: { file: 'e.wav' },
        },
      }),
    );
    expect(Object.keys(km.slots)).toEqual(['KeyD', 'KeyE']);
    expect(km.slots.KeyD?.mode).toBe('oneshot');
  });

  it('takes the display name from the file path when missing', () => {
    const km = parseKeymap(JSON.stringify({ version: 1, slots: { KeyF: { file: 'C:\\x\\y\\airhorn.wav' } } }));
    expect(km.slots.KeyF?.name).toBe('airhorn.wav');
  });

  it('reads exclusive groups as whole numbers from 0 (none) to MAX_GROUP', () => {
    const km = parseKeymap(
      JSON.stringify({
        version: 1,
        slots: { KeyA: { file: 'a', group: 99 }, KeyB: { file: 'b', group: 2.6 }, KeyC: { file: 'c', group: 'x' }, KeyD: { file: 'd', group: -1 } },
      }),
    );
    expect(km.slots.KeyA?.group).toBe(MAX_GROUP);
    expect(km.slots.KeyB?.group).toBe(3);
    expect(km.slots.KeyC?.group).toBe(0);
    expect(km.slots.KeyD?.group).toBe(0);
  });

  it('ignores the old tile arrangement (sounds stay on their keys)', () => {
    const km = parseKeymap(JSON.stringify({ version: 1, slots: { KeyA: { file: 'a.wav' } }, arrangement: { KeyA: 'KeyS', KeyS: 'KeyA' } }));
    expect(km).not.toHaveProperty('arrangement');
    expect(km.slots.KeyA?.file).toBe('a.wav');
  });

  it('fills new fields for older boards: random colour, no autokill, no fade', () => {
    const km = parseKeymap(JSON.stringify({ version: 1, slots: { KeyA: { file: 'a.wav' } } }), () => 0);
    expect(km.slots.KeyA).toMatchObject({ kills: 0, fadeOut: false, fadeSeconds: 1, color: KEY_COLORS[0] });
  });

  it('repairs bad new fields', () => {
    const km = parseKeymap(JSON.stringify({ version: 1, slots: { KeyA: { file: 'a.wav', kills: 77, fadeOut: 'yes', fadeSeconds: -4, color: 'pink', mode: 'weird' } } }), () => 0);
    expect(km.slots.KeyA).toMatchObject({ kills: MAX_GROUP, fadeOut: false, fadeSeconds: 0.1, color: KEY_COLORS[0], mode: 'oneshot' });
  });
});
