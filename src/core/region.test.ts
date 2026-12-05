import { describe, expect, it } from 'vitest';
import { clampRegion } from './region';

describe('clampRegion', () => {
  it('passes a valid region through', () => {
    expect(clampRegion(1, 2, 10)).toEqual({ start: 1, end: 2, adjusted: false });
  });

  it('treats a null end as end of file', () => {
    expect(clampRegion(1, null, 10)).toEqual({ start: 1, end: 10, adjusted: false });
  });

  it('clamps a negative start to 0', () => {
    expect(clampRegion(-3, 5, 10)).toEqual({ start: 0, end: 5, adjusted: true });
  });

  it('clamps an end past the duration', () => {
    expect(clampRegion(2, 99, 10)).toEqual({ start: 2, end: 10, adjusted: true });
  });

  it('falls back to the whole file when start >= end', () => {
    expect(clampRegion(5, 3, 10)).toEqual({ start: 0, end: 10, adjusted: true });
    expect(clampRegion(4, 4, 10)).toEqual({ start: 0, end: 10, adjusted: true });
  });

  it('falls back to the whole file when start is beyond the duration', () => {
    expect(clampRegion(12, null, 10)).toEqual({ start: 0, end: 10, adjusted: true });
  });

  it('treats NaN/Infinity as defaults', () => {
    expect(clampRegion(Number.NaN, Number.POSITIVE_INFINITY, 10)).toEqual({ start: 0, end: 10, adjusted: true });
  });
});
