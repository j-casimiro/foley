import { parseArrangement } from './arrangement';
import { clampGroup } from './groups';
import { clamp } from './levels';
import { KEY_MODES, MAX_FILE_VOLUME, MAX_MASTER_VOLUME, type KeyMode, type Keymap, type SlotSettings } from './types';

const SLOT_ID = /^(Shift\+)?[A-Za-z0-9]+$/;

export function serializeKeymap(km: Keymap): string {
  return JSON.stringify(km, null, 2);
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

function parseSlot(raw: unknown): SlotSettings | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.file !== 'string' || r.file === '') return null;

  const mode: KeyMode = KEY_MODES.includes(r.mode as KeyMode) ? (r.mode as KeyMode) : 'oneshot';
  const end = typeof r.end === 'number' && Number.isFinite(r.end) ? Math.max(0, r.end) : null;

  return {
    file: r.file,
    name: typeof r.name === 'string' && r.name !== '' ? r.name : baseName(r.file),
    mode,
    volume: clamp(num(r.volume, 100), 0, MAX_FILE_VOLUME),
    pan: clamp(num(r.pan, 0), -100, 100),
    start: Math.max(0, num(r.start, 0)),
    end,
    loop: r.loop === true,
    group: clampGroup(r.group),
  };
}

/**
 * Parses a keymap file. Throws on unreadable files; repairs or drops bad
 * individual values so one broken slot never blocks loading the whole board.
 */
export function parseKeymap(text: string): Keymap {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new Error(`Keymap is not valid JSON: ${(e as Error).message}`);
  }
  if (typeof raw !== 'object' || raw === null) throw new Error('Keymap must be a JSON object');
  const r = raw as Record<string, unknown>;
  if (r.version !== 1) throw new Error(`Unsupported keymap version: ${String(r.version)}`);

  const slots: Record<string, SlotSettings> = {};
  if (typeof r.slots === 'object' && r.slots !== null) {
    for (const [id, value] of Object.entries(r.slots)) {
      if (!SLOT_ID.test(id)) continue;
      const slot = parseSlot(value);
      if (slot) slots[id] = slot;
    }
  }

  return {
    version: 1,
    masterVolume: clamp(num(r.masterVolume, 100), 0, MAX_MASTER_VOLUME),
    slots,
    arrangement: parseArrangement(r.arrangement),
  };
}
