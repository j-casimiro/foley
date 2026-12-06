import { KEY_COLORS } from './colors';

/** How a key reacts to press/release. Sustain layers a new copy on every press. */
export type KeyMode = 'oneshot' | 'hold' | 'toggle' | 'sustain';

export const KEY_MODES: readonly KeyMode[] = ['oneshot', 'hold', 'toggle', 'sustain'];

/** Settings for one sound slot (a key, or Shift+key). */
export interface SlotSettings {
  /** Absolute path to the audio file. */
  file: string;
  /** Display name (defaults to the file name). */
  name: string;
  mode: KeyMode;
  /** Per-file volume in percent, 0–300. */
  volume: number;
  /** Pan, -100 (full left) to +100 (full right). */
  pan: number;
  /** Start offset in seconds. */
  start: number;
  /** End offset in seconds; null means "end of file". */
  end: number | null;
  /** Loop the trimmed region. */
  loop: boolean;
  /** Exclusive group, 0 = none; starting a key stops the others in its group. */
  group: number;
  /** Autokill: when played, stop every key in this group (0 = none). */
  kills: number;
  /** Fade out when stopped, instead of a quick cut. */
  fadeOut: boolean;
  /** Fade-out length in seconds (FADE_MIN..FADE_MAX). */
  fadeSeconds: number;
  /** Key colour, "#rrggbb". */
  color: string;
}

export const FADE_MIN = 0.1;
export const FADE_MAX = 10;

export interface Keymap {
  version: 1;
  /** Master volume in percent, 0–500. */
  masterVolume: number;
  /** Keyed by slot id: "KeyA" or "Shift+KeyA" (KeyboardEvent.code). */
  slots: Record<string, SlotSettings>;
}

export const MAX_FILE_VOLUME = 300;
export const MAX_MASTER_VOLUME = 500;

export function slotId(code: string, shift: boolean): string {
  return shift ? `Shift+${code}` : code;
}

export function emptyKeymap(): Keymap {
  return { version: 1, masterVolume: 100, slots: {} };
}

export function defaultSlot(file: string, name: string, color: string = KEY_COLORS[0]!): SlotSettings {
  return { file, name, mode: 'oneshot', volume: 100, pan: 0, start: 0, end: null, loop: false, group: 0, kills: 0, fadeOut: false, fadeSeconds: 1, color };
}
