import { describe, expect, it } from 'vitest';
import { waveformPeaks } from './waveform';

describe('waveformPeaks', () => {
  it('returns min/max per bucket across all channels', () => {
    const l = new Float32Array([0.1, -0.5, 0.2, 0.3]);
    const r = new Float32Array([0.0, 0.0, -0.9, 0.0]);
    expect(waveformPeaks([l, r], 2)).toEqual([
      { min: -0.5, max: expect.closeTo(0.1, 5) },
      { min: expect.closeTo(-0.9, 5), max: expect.closeTo(0.3, 5) },
    ]);
  });

  it('handles more buckets than samples and empty input', () => {
    expect(waveformPeaks([new Float32Array([0.5])], 3)).toHaveLength(3);
    expect(waveformPeaks([], 4)).toEqual([
      { min: 0, max: 0 },
      { min: 0, max: 0 },
      { min: 0, max: 0 },
      { min: 0, max: 0 },
    ]);
  });
});
