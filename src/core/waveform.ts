export interface Peak {
  min: number;
  max: number;
}

/** Min/max sample per bucket across all channels, for drawing a waveform. */
export function waveformPeaks(channels: readonly Float32Array[], buckets: number): Peak[] {
  const n = Math.max(1, Math.floor(buckets));
  const out: Peak[] = Array.from({ length: n }, () => ({ min: 0, max: 0 }));
  const len = channels[0]?.length ?? 0;
  if (len === 0) return out;
  for (let b = 0; b < n; b++) {
    const from = Math.floor((b * len) / n);
    const to = Math.max(from + 1, Math.floor(((b + 1) * len) / n));
    let min = Infinity;
    let max = -Infinity;
    for (const data of channels) {
      for (let i = from; i < to && i < len; i++) {
        const x = data[i]!;
        if (x < min) min = x;
        if (x > max) max = x;
      }
    }
    out[b] = { min: Number.isFinite(min) ? min : 0, max: Number.isFinite(max) ? max : 0 };
  }
  return out;
}
