import { beforeEach, describe, expect, it } from 'vitest';
import { KeyController, type Player } from './controller';
import type { KeyMode } from './types';

class FakePlayer implements Player {
  playing = new Set<string>();
  log: string[] = [];
  start(id: string) {
    this.log.push(`start ${id}`);
    this.playing.add(id);
  }
  stop(id: string) {
    this.log.push(`stop ${id}`);
    this.playing.delete(id);
  }
  stopAll() {
    this.log.push('stopAll');
    this.playing.clear();
  }
  isPlaying(id: string) {
    return this.playing.has(id);
  }
}

describe('KeyController', () => {
  let player: FakePlayer;
  let modes: Record<string, KeyMode>;
  let ctl: KeyController;

  beforeEach(() => {
    player = new FakePlayer();
    modes = {};
    ctl = new KeyController(player, (id) => modes[id] ?? null);
  });

  it('ignores unmapped keys', () => {
    ctl.keyDown('KeyA', false, false);
    ctl.keyUp('KeyA');
    expect(player.log).toEqual([]);
  });

  it('ignores auto-repeat keydown', () => {
    modes.KeyA = 'toggle';
    ctl.keyDown('KeyA', false, false);
    ctl.keyDown('KeyA', false, true);
    ctl.keyDown('KeyA', false, true);
    expect(player.log).toEqual(['start KeyA']);
  });

  describe('oneshot', () => {
    it('starts on press, ignores release, restarts on retrigger', () => {
      modes.KeyA = 'oneshot';
      ctl.keyDown('KeyA', false, false);
      ctl.keyUp('KeyA');
      expect(player.isPlaying('KeyA')).toBe(true);
      ctl.keyDown('KeyA', false, false);
      expect(player.log).toEqual(['start KeyA', 'start KeyA']);
    });
  });

  describe('hold', () => {
    it('plays while held and stops on release', () => {
      modes.KeyA = 'hold';
      ctl.keyDown('KeyA', false, false);
      expect(player.isPlaying('KeyA')).toBe(true);
      ctl.keyUp('KeyA');
      expect(player.isPlaying('KeyA')).toBe(false);
    });

    it('stops the slot that was started even if Shift changed before release', () => {
      modes['Shift+KeyA'] = 'hold';
      ctl.keyDown('KeyA', true, false);
      ctl.keyUp('KeyA'); // Shift already released; still the Shift slot
      expect(player.log).toEqual(['start Shift+KeyA', 'stop Shift+KeyA']);
    });

    it('releaseHeld stops every held sound (window lost focus)', () => {
      modes.KeyA = 'hold';
      modes.KeyB = 'hold';
      modes.KeyC = 'oneshot';
      ctl.keyDown('KeyA', false, false);
      ctl.keyDown('KeyB', false, false);
      ctl.keyDown('KeyC', false, false);
      ctl.releaseHeld();
      expect(player.isPlaying('KeyA')).toBe(false);
      expect(player.isPlaying('KeyB')).toBe(false);
      expect(player.isPlaying('KeyC')).toBe(true);
      ctl.keyUp('KeyA');
      expect(player.log.filter((l) => l === 'stop KeyA')).toHaveLength(1);
    });
  });

  describe('toggle', () => {
    it('press starts, next press stops, release does nothing', () => {
      modes.KeyA = 'toggle';
      ctl.keyDown('KeyA', false, false);
      ctl.keyUp('KeyA');
      expect(player.isPlaying('KeyA')).toBe(true);
      ctl.keyDown('KeyA', false, false);
      ctl.keyUp('KeyA');
      expect(player.isPlaying('KeyA')).toBe(false);
    });

    it('starts again if the sound already ended on its own', () => {
      modes.KeyA = 'toggle';
      ctl.keyDown('KeyA', false, false);
      player.playing.delete('KeyA'); // finished naturally
      ctl.keyDown('KeyA', false, false);
      expect(player.log).toEqual(['start KeyA', 'start KeyA']);
    });
  });

  it('Shift layer and normal layer are independent slots', () => {
    modes.KeyA = 'toggle';
    modes['Shift+KeyA'] = 'toggle';
    ctl.keyDown('KeyA', false, false);
    ctl.keyUp('KeyA');
    ctl.keyDown('KeyA', true, false);
    expect(player.isPlaying('KeyA')).toBe(true);
    expect(player.isPlaying('Shift+KeyA')).toBe(true);
  });

  it('panic stops everything and forgets held keys', () => {
    modes.KeyA = 'hold';
    ctl.keyDown('KeyA', false, false);
    ctl.panic();
    ctl.keyUp('KeyA');
    expect(player.log).toEqual(['start KeyA', 'stopAll']);
  });

  describe('sustain', () => {
    it('starts on every press and ignores release (the engine layers the copies)', () => {
      modes.KeyA = 'sustain';
      ctl.keyDown('KeyA', false, false);
      ctl.keyUp('KeyA');
      ctl.keyDown('KeyA', false, false);
      expect(player.log).toEqual(['start KeyA', 'start KeyA']);
    });
  });

  describe('stopKey (Alt + key)', () => {
    it('stops that slot in any mode', () => {
      modes.KeyA = 'oneshot';
      modes['Shift+KeyB'] = 'sustain';
      ctl.keyDown('KeyA', false, false);
      ctl.stopKey('KeyA', false);
      ctl.stopKey('KeyB', true);
      expect(player.log).toEqual(['start KeyA', 'stop KeyA', 'stop Shift+KeyB']);
    });

    it('forgets a held key so its release does not stop it twice', () => {
      modes.KeyA = 'hold';
      ctl.keyDown('KeyA', false, false);
      ctl.stopKey('KeyA', false);
      ctl.keyUp('KeyA');
      expect(player.log).toEqual(['start KeyA', 'stop KeyA']);
    });

    it('ignores empty keys', () => {
      ctl.stopKey('KeyQ', false);
      expect(player.log).toEqual([]);
    });
  });
});
