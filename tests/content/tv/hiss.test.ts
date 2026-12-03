import { describe, expect, it } from 'vitest';
import { MAX_HISS_FRAMES, hissBufferFrames, noiseSamples } from '../../../src/content/tv/hiss';

describe('noiseSamples', () => {
  it('keeps every sample within [-1, 1]', () => {
    const samples = noiseSamples(12345, 20_000);
    expect(samples.length).toBe(20_000);
    for (const s of samples) {
      expect(s).toBeGreaterThanOrEqual(-1);
      expect(s).toBeLessThanOrEqual(1);
    }
  });

  it('is deterministic for a seed and differs between seeds', () => {
    expect(Array.from(noiseSamples(7, 64))).toEqual(Array.from(noiseSamples(7, 64)));
    expect(Array.from(noiseSamples(7, 64))).not.toEqual(Array.from(noiseSamples(8, 64)));
  });

  it('is roughly zero-mean noise rather than a constant', () => {
    const samples = noiseSamples(99, 48_000);
    let sum = 0;
    for (const s of samples) sum += s;
    expect(Math.abs(sum / samples.length)).toBeLessThan(0.02);
    expect(new Set(samples.slice(0, 100)).size).toBeGreaterThan(90);
  });

  it('gives an empty array for an unusable length and floors and caps the rest', () => {
    expect(noiseSamples(1, 0).length).toBe(0);
    expect(noiseSamples(1, -5).length).toBe(0);
    expect(noiseSamples(1, Number.NaN).length).toBe(0);
    expect(noiseSamples(1, Number.POSITIVE_INFINITY).length).toBe(0);
    expect(noiseSamples(1, 10.9).length).toBe(10);
    expect(noiseSamples(1, MAX_HISS_FRAMES + 10).length).toBe(MAX_HISS_FRAMES);
  });
});

describe('hissBufferFrames', () => {
  it('is two seconds of frames at the sample rate', () => {
    expect(hissBufferFrames(48_000)).toBe(96_000);
    expect(hissBufferFrames(44_100)).toBe(88_200);
  });

  it('clamps unusable and huge sample rates', () => {
    expect(hissBufferFrames(0)).toBe(1);
    expect(hissBufferFrames(Number.NaN)).toBe(1);
    expect(hissBufferFrames(1e9)).toBe(MAX_HISS_FRAMES);
  });
});
