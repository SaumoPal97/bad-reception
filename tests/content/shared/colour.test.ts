import { describe, expect, it } from 'vitest';
import { isSaturatedRed, relativeLuminance, toHsl } from '../../../src/content/shared/colour';
import { TEST_CARD_PALETTE } from '../../../src/content/shared/palette';

describe('relativeLuminance', () => {
  it('is 0 for black and 1 for white', () => {
    expect(relativeLuminance({ r: 0, g: 0, b: 0 })).toBe(0);
    expect(relativeLuminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 12);
  });
});

describe('isSaturatedRed', () => {
  it('is true for pure red', () => {
    expect(isSaturatedRed({ r: 255, g: 0, b: 0 })).toBe(true);
  });

  it('is false for the brick test-card tone, a muted red at saturation 0.45', () => {
    const brick = TEST_CARD_PALETTE.brick;
    const { h, s } = toHsl(brick);
    expect(h <= 30 || h >= 330).toBe(true);
    expect(s).toBeLessThanOrEqual(0.5);
    expect(isSaturatedRed(brick)).toBe(false);
  });
});
