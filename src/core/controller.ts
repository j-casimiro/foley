import { slotId, type KeyMode } from './types';

/** What the controller needs from the audio engine. */
export interface Player {
  /** Start the slot from the top (restarting it if it's already playing). */
  start(id: string): void;
  stop(id: string): void;
  stopAll(): void;
  isPlaying(id: string): boolean;
}

/**
 * Turns raw key events into play/stop calls according to each slot's mode.
 * Pure logic: no DOM, no audio, so it is unit-tested directly.
 */
export class KeyController {
  /** Physical key code -> slot it started in hold mode. */
  private held = new Map<string, string>();

  constructor(
    private readonly player: Player,
    private readonly modeOf: (slotId: string) => KeyMode | null,
  ) {}

  keyDown(code: string, shift: boolean, repeat: boolean): void {
    if (repeat) return;
    const id = slotId(code, shift);
    const mode = this.modeOf(id);
    if (!mode) return;

    switch (mode) {
      case 'oneshot':
      case 'sustain': // the engine layers a new copy instead of restarting
        this.player.start(id);
        break;
      case 'hold':
        this.held.set(code, id);
        this.player.start(id);
        break;
      case 'toggle':
        if (this.player.isPlaying(id)) this.player.stop(id);
        else this.player.start(id);
        break;
    }
  }

  keyUp(code: string): void {
    // Look up by physical key, so releasing Shift first still stops the right slot.
    const id = this.held.get(code);
    if (id === undefined) return;
    this.held.delete(code);
    this.player.stop(id);
  }

  /** Alt + key: stop that slot whatever its mode. */
  stopKey(code: string, shift: boolean): void {
    const id = slotId(code, shift);
    if (!this.modeOf(id)) return;
    if (this.held.get(code) === id) this.held.delete(code);
    this.player.stop(id);
  }

  /** Stop every hold-mode sound; call when the window loses focus (keyup will never arrive). */
  releaseHeld(): void {
    for (const id of this.held.values()) this.player.stop(id);
    this.held.clear();
  }

  panic(): void {
    this.held.clear();
    this.player.stopAll();
  }
}
