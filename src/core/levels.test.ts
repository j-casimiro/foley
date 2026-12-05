import { describe, expect, it } from 'vitest';
import { fileGain, masterGain, panValue } from './levels';

describe('levels', () => {
  it('maps per-file volume percent to gain, clamped to 0–3', () => {
    expect(fileGain(100)).toBe(1);
    expect(fileGain(250)).toBe(2.5);
    expect(fileGain(301)).toBe(3);
    expect(fileGain(-5)).toBe(0);
    expect(fileGain(Number.NaN)).toBe(1);
  });

  it('maps master volume percent to gain, clamped to 0–5', () => {
    expect(masterGain(500)).toBe(5);
    expect(masterGain(900)).toBe(5);
    expect(masterGain(0)).toBe(0);
    expect(masterGain(Number.NaN)).toBe(1);
  });

  it('maps pan -100..100 to -1..1', () => {
    expect(panValue(-100)).toBe(-1);
    expect(panValue(50)).toBe(0.5);
    expect(panValue(250)).toBe(1);
    expect(panValue(Number.NaN)).toBe(0);
  });
});
