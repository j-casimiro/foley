import { clampGroup } from './groups';
import { clamp } from './levels';
import { FADE_MAX, FADE_MIN, KEY_MODES, MAX_FILE_VOLUME, type KeyMode, type SlotSettings } from './types';

/** A named set of key settings that can be applied to any key (no sound file). */
export type SlotPreset = { name: string } & Omit<SlotSettings, 'file' | 'name' | 'color'>;

export function presetFromSlot(name: string, s: SlotSettings): SlotPreset {
  return { name, mode: s.mode, volume: s.volume, pan: s.pan, start: s.start, end: s.end, loop: s.loop, group: s.group, kills: s.kills, fadeOut: s.fadeOut, fadeSeconds: s.fadeSeconds };
}

export function applyPreset(target: SlotSettings, p: SlotPreset): SlotSettings {
  return { ...target, mode: p.mode, volume: p.volume, pan: p.pan, start: p.start, end: p.end, loop: p.loop, group: p.group, kills: p.kills, fadeOut: p.fadeOut, fadeSeconds: p.fadeSeconds };
}

/** Insert or replace (same name, ignoring case); returns a new list sorted by name. */
export function upsertPreset(list: readonly SlotPreset[], p: SlotPreset): SlotPreset[] {
  const key = p.name.toLowerCase();
  return [...list.filter((x) => x.name.toLowerCase() !== key), p].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
}

export function serializePresets(list: readonly SlotPreset[]): string {
  return JSON.stringify({ version: 1, presets: list }, null, 2);
}

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Never throws: an unreadable presets file just means "no presets yet". */
export function parsePresets(text: string): SlotPreset[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return [];
  }
  const r = raw as { version?: unknown; presets?: unknown } | null;
  if (!r || r.version !== 1 || !Array.isArray(r.presets)) return [];

  const out: SlotPreset[] = [];
  for (const item of r.presets) {
    if (typeof item !== 'object' || item === null) continue;
    const p = item as Record<string, unknown>;
    if (typeof p.name !== 'string' || p.name.trim() === '') continue;
    out.push({
      name: p.name.trim(),
      mode: KEY_MODES.includes(p.mode as KeyMode) ? (p.mode as KeyMode) : 'oneshot',
      volume: clamp(num(p.volume, 100), 0, MAX_FILE_VOLUME),
      pan: clamp(num(p.pan, 0), -100, 100),
      start: Math.max(0, num(p.start, 0)),
      end: typeof p.end === 'number' && Number.isFinite(p.end) ? Math.max(0, p.end) : null,
      loop: p.loop === true,
      group: clampGroup(p.group),
      kills: clampGroup(p.kills),
      fadeOut: p.fadeOut === true,
      fadeSeconds: clamp(num(p.fadeSeconds, 1), FADE_MIN, FADE_MAX),
    });
  }
  return out;
}

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;

/** File name for a named board preset; safe on Windows. Throws on an empty name. */
export function boardFileName(name: string): string {
  let n = name
    .trim()
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/[. ]+$/, '')
    .slice(0, 100);
  if (n === '') throw new Error('Board preset needs a name');
  if (RESERVED.test(n)) n = `_${n}`;
  return `${n}.json`;
}
