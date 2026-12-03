import { describe, expect, it } from 'vitest';
import {
  NOISE_GREY_MAX,
  NOISE_GREY_MIN,
  NOISE_MAX_HEIGHT,
  NOISE_MAX_WIDTH,
  mulberry32,
  noiseFrame,
} from '../../../src/content/shared/noise';

describe('mulberry32', () => {
  it('repeats its sequence for the same seed and stays in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 100; i += 1) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('noiseFrame', () => {
  it('gives the same bytes for the same arguments, so the calm grain never changes', () => {
    const first = noiseFrame(7, 0, 160, 90, null);
    const second = noiseFrame(7, 0, 160, 90, null);
    expect(second.data).toEqual(first.data);
    expect(noiseFrame(7, 1, 160, 90, null).data).not.toEqual(first.data);
  });

  it('clamps a 1000 × 1000 request to a 320 × 180 frame', () => {
    const frame = noiseFrame(1, 0, 1000, 1000, null);
    expect(frame.width).toBe(NOISE_MAX_WIDTH);
    expect(frame.height).toBe(NOISE_MAX_HEIGHT);
    expect(frame.data.length).toBe(320 * 180 * 4);
  });

  it('gives an empty frame for 0 or negative sizes', () => {
    expect(noiseFrame(1, 0, 0, 90, null).data.length).toBe(0);
    expect(noiseFrame(1, 0, 160, -5, null).data.length).toBe(0);
  });

  it('draws grey pixels inside the noise range with alpha 255', () => {
    const { data } = noiseFrame(3, 5, 64, 36, { cx: 0.5, cy: 0.4, scale: 0.6 });
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? -1;
      expect(data[i + 1]).toBe(r);
      expect(data[i + 2]).toBe(r);
      expect(data[i + 3]).toBe(255);
      expect(r).toBeGreaterThanOrEqual(NOISE_GREY_MIN);
      expect(r).toBeLessThanOrEqual(NOISE_GREY_MAX);
    }
  });

  it('differs when a FigureMask is given', () => {
    const plain = noiseFrame(9, 2, 320, 180, null);
    const haunted = noiseFrame(9, 2, 320, 180, { cx: 0.62, cy: 0.42, scale: 0.45 });
    expect(haunted.data).not.toEqual(plain.data);
  });
});
