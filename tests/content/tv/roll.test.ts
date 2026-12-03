import { describe, expect, it } from 'vitest';
import {
  ROLL_BAND_COUNT,
  ROLL_BAR_SHARE,
  ROLL_MAX_TEAR,
  rollGeometry,
} from '../../../src/content/tv/roll';

const H = 480;
const BAR = 0.08 * H;

describe('rollGeometry', () => {
  it('makes the blanking bar 8 % of the picture height', () => {
    expect(ROLL_BAR_SHARE).toBe(0.08);
    expect(rollGeometry(0.3, H).barHeight).toBeCloseTo(BAR, 9);
    expect(rollGeometry(0.3, 1000).barHeight).toBeCloseTo(80, 9);
  });

  it('moves from 0 at the start to H + bar at the end, half way at 0.5', () => {
    expect(rollGeometry(0, H).offset).toBe(0);
    expect(rollGeometry(1, H).offset).toBeCloseTo(H + BAR, 9);
    expect(rollGeometry(0.5, H).offset).toBeCloseTo((H + BAR) / 2, 9);
  });

  it('starts and ends slowly', () => {
    const early = rollGeometry(0.1, H).offset;
    const late = rollGeometry(0.9, H).offset;
    expect(early).toBeLessThan(0.1 * (H + BAR));
    expect(late).toBeGreaterThan(0.9 * (H + BAR));
  });

  it('clamps progress outside 0..1', () => {
    expect(rollGeometry(-2, H)).toEqual(rollGeometry(0, H));
    expect(rollGeometry(7, H)).toEqual(rollGeometry(1, H));
  });

  it('treats non-finite progress and height as 0 without throwing', () => {
    expect(rollGeometry(Number.NaN, H)).toEqual(rollGeometry(0, H));
    expect(rollGeometry(Number.POSITIVE_INFINITY, H)).toEqual(rollGeometry(0, H));
    const flat = rollGeometry(0.5, Number.NaN);
    expect(flat.offset).toBe(0);
    expect(flat.barHeight).toBe(0);
    expect(rollGeometry(0.5, -10).offset).toBe(0);
    expect(rollGeometry(0.5, Number.POSITIVE_INFINITY).offset).toBe(0);
  });

  it('gives 12 band shifts within 4 % of the width, the same on every call', () => {
    for (const p of [0, 0.25, 0.5, 0.75, 1]) {
      const { bandOffsets } = rollGeometry(p, H);
      expect(bandOffsets).toHaveLength(ROLL_BAND_COUNT);
      for (const shift of bandOffsets) {
        expect(Number.isFinite(shift)).toBe(true);
        expect(Math.abs(shift)).toBeLessThanOrEqual(ROLL_MAX_TEAR);
      }
      expect(rollGeometry(p, H)).toEqual(rollGeometry(p, H));
    }
  });

  it('tears the bands near the bar more than the bands far from it', () => {
    const start = rollGeometry(0, H).bandOffsets.map(Math.abs);
    const middle = rollGeometry(0.5, H).bandOffsets.map(Math.abs);
    const end = rollGeometry(1, H).bandOffsets.map(Math.abs);

    // At progress 0 the bar sits just above the Screen, so the lower half does not tear;
    // at progress 1 it sits just below, so the upper half does not.
    for (let i = 6; i < ROLL_BAND_COUNT; i += 1) expect(start[i]).toBe(0);
    for (let i = 0; i < 6; i += 1) expect(end[i]).toBe(0);

    // The top band tears more when the bar is next to it than when the bar is half way.
    expect(start[0] ?? 0).toBeGreaterThan(middle[0] ?? 0);
    // The middle bands tear when the bar crosses them, and not when it is at the bottom.
    expect(middle[5] ?? 0).toBeGreaterThan(end[5] ?? 0);
    expect(middle[6] ?? 0).toBeGreaterThan(start[6] ?? 0);
  });
});
