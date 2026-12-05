import { MAX_FILE_VOLUME, MAX_MASTER_VOLUME } from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function percentToGain(percent: number, maxPercent: number): number {
  if (!Number.isFinite(percent)) return 1;
  return clamp(percent, 0, maxPercent) / 100;
}

/** Per-file volume percent (0–300) to GainNode gain (0–3). */
export const fileGain = (percent: number) => percentToGain(percent, MAX_FILE_VOLUME);

/** Master volume percent (0–500) to GainNode gain (0–5). */
export const masterGain = (percent: number) => percentToGain(percent, MAX_MASTER_VOLUME);

/** Pan -100..100 to StereoPannerNode pan -1..1. */
export function panValue(pan: number): number {
  if (!Number.isFinite(pan)) return 0;
  return clamp(pan, -100, 100) / 100;
}
