export interface Region {
  start: number;
  end: number;
  /** True when the requested region was out of range and had to be changed. */
  adjusted: boolean;
}

/** Shortest playable region; anything shorter falls back to the whole file. */
export const MIN_REGION_SECONDS = 0.005;

/**
 * Clamps a start/end trim to the buffer: start >= 0, end <= duration, start < end.
 * An unusable region (start >= end) falls back to the whole file so a key
 * never goes silent because of a typo in the trim fields.
 */
export function clampRegion(start: number, end: number | null, duration: number): Region {
  let adjusted = false;

  let s = Number.isFinite(start) ? start : 0;
  if (!Number.isFinite(start)) adjusted = true;
  if (s < 0) {
    s = 0;
    adjusted = true;
  }

  let e: number;
  if (end === null) {
    e = duration;
  } else if (!Number.isFinite(end)) {
    e = duration;
    adjusted = true;
  } else {
    e = end;
    if (e > duration) {
      e = duration;
      adjusted = true;
    }
  }

  if (e - s < MIN_REGION_SECONDS) {
    return { start: 0, end: duration, adjusted: true };
  }
  return { start: s, end: e, adjusted };
}
