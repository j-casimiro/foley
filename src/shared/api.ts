/** The only surface the renderer gets from the preload (window.soundboard). */
export interface SoundboardApi {
  /** Reads an audio file from disk (audio extensions only). */
  readAudioFile(path: string): Promise<Uint8Array>;
  /** Absolute path of a file dropped onto the window. */
  pathForFile(file: File): string;
  pickAudioFile(): Promise<string | null>;

  /** Keymap files (for sharing/backup). Save As shows a dialog and returns the chosen path. */
  saveKeymapAs(json: string): Promise<string | null>;
  saveKeymap(path: string, json: string): Promise<void>;
  openKeymap(): Promise<{ path: string; text: string } | null>;
  autosave(json: string): Promise<void>;
  autoload(): Promise<string | null>;

  /** Settings presets (one app-wide file). */
  loadSettingsPresets(): Promise<string | null>;
  saveSettingsPresets(json: string): Promise<void>;

  /** Named board presets stored inside the app. */
  listBoards(): Promise<string[]>;
  saveBoard(name: string, json: string): Promise<void>;
  loadBoard(name: string): Promise<string>;
  deleteBoard(name: string): Promise<void>;

  /** Smoke-test mode only: report the result and let the app exit. */
  smokeResult(result: SmokeResult): void;
}

export interface SmokeResult {
  ok: boolean;
  details: string[];
}

export const AUDIO_EXTENSIONS = ['wav', 'mp3', 'ogg', 'oga', 'flac', 'm4a', 'aac', 'opus', 'webm'];

export function isAudioPath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return AUDIO_EXTENSIONS.includes(ext);
}

declare global {
  interface Window {
    soundboard: SoundboardApi;
  }
}
