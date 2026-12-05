import { beforeEach, describe, expect, it } from 'vitest';
import { MAX_GROUP } from './groups';
import { presetFromSlot } from './presets';
import { BoardSession } from './session';
import { defaultSlot, emptyKeymap } from './types';

describe('BoardSession', () => {
  let s: BoardSession;
  beforeEach(() => {
    s = new BoardSession();
  });

  it('starts empty, clean and untitled', () => {
    expect(s.keymap).toEqual(emptyKeymap());
    expect(s.dirty).toBe(false);
    expect(s.source).toBeNull();
    expect(s.displayName()).toBe('Untitled board');
  });

  describe('assignFile', () => {
    it('creates a default slot named after the file and marks dirty', () => {
      const id = s.assignFile('KeyA', false, 'C:\\sfx\\Air Horn.wav');
      expect(id).toBe('KeyA');
      expect(s.slot('KeyA')).toEqual(defaultSlot('C:\\sfx\\Air Horn.wav', 'Air Horn'));
      expect(s.dirty).toBe(true);
    });

    it('uses the Shift layer slot when shift is true', () => {
      expect(s.assignFile('KeyA', true, '/x/bell.mp3')).toBe('Shift+KeyA');
      expect(s.slot('KeyA')).toBeUndefined();
    });

    it('replacing a sound keeps mode/volume/pan/loop/group but resets the trim and name', () => {
      s.assignFile('KeyA', false, '/x/a.wav');
      s.updateSlot('KeyA', { mode: 'hold', volume: 150, pan: 30, loop: true, start: 1, end: 2, name: 'Custom', group: 4 });
      s.assignFile('KeyA', false, '/x/b.wav');
      expect(s.slot('KeyA')).toEqual({ file: '/x/b.wav', name: 'b', mode: 'hold', volume: 150, pan: 30, loop: true, start: 0, end: null, group: 4 });
    });
  });

  describe('updateSlot', () => {
    beforeEach(() => {
      s.assignFile('KeyA', false, '/x/a.wav');
    });

    it('clamps values into range', () => {
      s.updateSlot('KeyA', { volume: 900, pan: -400, start: -2, end: -1 });
      expect(s.slot('KeyA')).toMatchObject({ volume: 300, pan: -100, start: 0, end: 0 });
    });

    it('treats NaN numbers as "no change"', () => {
      s.updateSlot('KeyA', { volume: Number.NaN, start: Number.NaN });
      expect(s.slot('KeyA')).toMatchObject({ volume: 100, start: 0 });
    });

    it('allows clearing the end back to "end of file"', () => {
      s.updateSlot('KeyA', { end: 2 });
      s.updateSlot('KeyA', { end: null });
      expect(s.slot('KeyA')?.end).toBeNull();
    });

    it('ignores updates to empty slots', () => {
      expect(s.updateSlot('KeyZ', { volume: 50 })).toBe(false);
      expect(s.slot('KeyZ')).toBeUndefined();
    });

    it('never changes the file through updateSlot', () => {
      s.updateSlot('KeyA', { file: '/evil.wav' } as never);
      expect(s.slot('KeyA')?.file).toBe('/x/a.wav');
    });
  });

  it('clearSlot removes the sound and marks dirty', () => {
    s.assignFile('KeyA', false, '/x/a.wav');
    s.markSaved({ kind: 'board', name: 'Sunday' });
    s.clearSlot('KeyA');
    expect(s.slot('KeyA')).toBeUndefined();
    expect(s.dirty).toBe(true);
  });

  it('setMasterVolume clamps to 0–500', () => {
    s.setMasterVolume(800);
    expect(s.keymap.masterVolume).toBe(500);
    s.setMasterVolume(-1);
    expect(s.keymap.masterVolume).toBe(0);
    expect(s.dirty).toBe(true);
  });

  it('applySettingsPreset copies settings but keeps the file', () => {
    s.assignFile('KeyA', false, '/x/a.wav');
    const preset = presetFromSlot('Loud loop', { ...defaultSlot('/y', 'y'), volume: 250, loop: true, mode: 'toggle' });
    s.applySettingsPreset('KeyA', preset);
    expect(s.slot('KeyA')).toMatchObject({ file: '/x/a.wav', volume: 250, loop: true, mode: 'toggle' });
  });

  it('usedFiles lists every distinct file', () => {
    s.assignFile('KeyA', false, '/x/a.wav');
    s.assignFile('KeyA', true, '/x/a.wav');
    s.assignFile('KeyB', false, '/x/b.wav');
    expect([...s.usedFiles()].sort()).toEqual(['/x/a.wav', '/x/b.wav']);
  });

  describe('sources, saving and naming', () => {
    it('load replaces the board and is clean', () => {
      const km = emptyKeymap();
      km.slots.KeyQ = defaultSlot('/q.wav', 'q');
      s.assignFile('KeyA', false, '/x/a.wav');
      s.load(km, { kind: 'file', path: 'C:\\boards\\event.json' });
      expect(s.slot('KeyA')).toBeUndefined();
      expect(s.slot('KeyQ')).toBeDefined();
      expect(s.dirty).toBe(false);
      expect(s.displayName()).toBe('event.json');
    });

    it('load keeps its own copy of the keymap', () => {
      const km = emptyKeymap();
      s.load(km, null);
      s.setMasterVolume(10);
      expect(km.masterVolume).toBe(100);
    });

    it('markSaved records where the board lives and clears dirty', () => {
      s.setMasterVolume(80);
      s.markSaved({ kind: 'board', name: 'Sunday service' });
      expect(s.dirty).toBe(false);
      expect(s.displayName()).toBe('Sunday service');
    });

    it('forgetSource turns a deleted board back into an unsaved one', () => {
      s.markSaved({ kind: 'board', name: 'Old' });
      s.forgetSource({ kind: 'board', name: 'Old' });
      expect(s.source).toBeNull();
      expect(s.dirty).toBe(true);
      s.markSaved({ kind: 'board', name: 'Keep' });
      s.forgetSource({ kind: 'board', name: 'Other' });
      expect(s.source).toEqual({ kind: 'board', name: 'Keep' });
    });
  });

  describe('autosave', () => {
    it('round-trips the board, source and dirty flag', () => {
      s.assignFile('KeyA', false, '/x/a.wav');
      s.markSaved({ kind: 'board', name: 'Sunday' });
      s.setMasterVolume(120);

      const restored = new BoardSession();
      restored.restoreAutosave(s.autosavePayload());
      expect(restored.keymap).toEqual(s.keymap);
      expect(restored.source).toEqual({ kind: 'board', name: 'Sunday' });
      expect(restored.dirty).toBe(true);
    });

    it('autosave payload is still a valid keymap file', async () => {
      const { parseKeymap } = await import('./keymap');
      s.assignFile('KeyA', false, '/x/a.wav');
      expect(parseKeymap(s.autosavePayload()).slots.KeyA?.file).toBe('/x/a.wav');
    });

    it('ignores a malformed session block', () => {
      const text = JSON.stringify({ ...emptyKeymap(), session: { source: { kind: 'nope' }, dirty: 'yes' } });
      s.restoreAutosave(text);
      expect(s.source).toBeNull();
      expect(s.dirty).toBe(false);
    });

    it('throws on an unreadable autosave so the UI can report it', () => {
      expect(() => s.restoreAutosave('{oops')).toThrow();
    });
  });

  describe('rearranging tiles', () => {
    it('swaps tile positions without touching the sounds', () => {
      s.assignFile('KeyA', false, '/x/a.wav');
      s.markSaved(null);
      expect(s.swapTiles('KeyA', 'KeyS')).toBe(true);
      expect(s.keymap.arrangement).toEqual({ KeyA: 'KeyS', KeyS: 'KeyA' });
      expect(s.slot('KeyA')?.file).toBe('/x/a.wav');
      expect(s.slot('KeyS')).toBeUndefined();
      expect(s.dirty).toBe(true);
    });

    it('ignores swaps that change nothing', () => {
      expect(s.swapTiles('KeyA', 'KeyA')).toBe(false);
      expect(s.swapTiles('Escape', 'KeyA')).toBe(false);
      expect(s.dirty).toBe(false);
    });

    it('resetArrangement restores the standard keyboard', () => {
      s.swapTiles('KeyA', 'KeyS');
      s.resetArrangement();
      expect(s.keymap.arrangement).toEqual({});
    });
  });

  it('updateSlot sets the exclusive group as a whole number 0..MAX_GROUP', () => {
    s.assignFile('KeyA', false, '/x/a.wav');
    s.updateSlot('KeyA', { group: 3 });
    expect(s.slot('KeyA')?.group).toBe(3);
    s.updateSlot('KeyA', { group: 42 });
    expect(s.slot('KeyA')?.group).toBe(MAX_GROUP);
    s.updateSlot('KeyA', { group: -2 });
    expect(s.slot('KeyA')?.group).toBe(0);
  });

  describe('undo', () => {
    it('restores a cleared key', () => {
      s.assignFile('KeyA', false, '/x/a.wav');
      s.clearSlot('KeyA');
      expect(s.undo()).toBe(true);
      expect(s.slot('KeyA')?.file).toBe('/x/a.wav');
    });

    it('reverts a tile swap and a layout reset', () => {
      s.swapTiles('KeyA', 'KeyS');
      s.resetArrangement();
      s.undo();
      expect(s.keymap.arrangement).toEqual({ KeyA: 'KeyS', KeyS: 'KeyA' });
      s.undo();
      expect(s.keymap.arrangement).toEqual({});
    });

    it('reverts assigning a file', () => {
      s.assignFile('KeyA', false, '/x/a.wav');
      s.undo();
      expect(s.slot('KeyA')).toBeUndefined();
    });

    it('undoes several steps in order and reports when there is nothing left', () => {
      s.assignFile('KeyA', false, '/x/a.wav');
      s.swapTiles('KeyA', 'KeyB');
      s.clearSlot('KeyA');
      expect(s.undo()).toBe(true);
      expect(s.slot('KeyA')).toBeDefined();
      expect(s.undo()).toBe(true);
      expect(s.keymap.arrangement).toEqual({});
      expect(s.undo()).toBe(true);
      expect(s.slot('KeyA')).toBeUndefined();
      expect(s.undo()).toBe(false);
    });

    it('marks the board dirty and is cleared by loading another board', () => {
      s.assignFile('KeyA', false, '/x/a.wav');
      s.markSaved(null);
      s.clearSlot('KeyA');
      s.undo();
      expect(s.dirty).toBe(true);
      s.clearSlot('KeyA');
      s.load(emptyKeymap(), null);
      expect(s.undo()).toBe(false);
    });
  });
});
