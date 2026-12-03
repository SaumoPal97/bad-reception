import { describe, expect, it } from 'vitest';
import { GLYPHS } from '../../src/content/shared/bitmap-font';
import { HEADLINE, headlineScale, lampOpacity } from '../../src/demo/page';

describe('headlineScale', () => {
  it('is the whole number of bitmap widths that fit, from 2 to 6', () => {
    expect(headlineScale(400, 70)).toBe(5);
    expect(headlineScale(420, 70)).toBe(6);
    expect(headlineScale(419, 70)).toBe(5);
    expect(headlineScale(2000, 70)).toBe(6);
    expect(headlineScale(140, 70)).toBe(2);
    expect(headlineScale(100, 70)).toBe(2);
    expect(headlineScale(0, 70)).toBe(2);
  });

  it('is 2 for any input it cannot use', () => {
    for (const [a, b] of [
      [Number.NaN, 70],
      [400, Number.NaN],
      [Infinity, 70],
      [400, Infinity],
      [400, 0],
      [400, -5],
      [-400, 70],
    ] as const) {
      expect(headlineScale(a, b)).toBe(2);
    }
  });

  it('always gives a whole number from 2 to 6', () => {
    for (let a = -50; a <= 1000; a += 7.3) {
      for (const b of [1, 13, 64.5, 71, 500]) {
        const s = headlineScale(a, b);
        expect(Number.isInteger(s)).toBe(true);
        expect(s).toBeGreaterThanOrEqual(2);
        expect(s).toBeLessThanOrEqual(6);
      }
    }
  });
});

describe('HEADLINE', () => {
  it('is "Bad Reception" with a glyph for every character', () => {
    expect(HEADLINE).toBe('Bad Reception');
    for (const ch of HEADLINE) expect(GLYPHS.has(ch), ch).toBe(true);
  });
});

describe('lampOpacity', () => {
  it('runs from 0.25 at signal 0 to 1 at signal 100', () => {
    expect(lampOpacity(0)).toBe(0.25);
    expect(lampOpacity(100)).toBe(1);
    expect(lampOpacity(45)).toBe(0.59);
    expect(lampOpacity(-10)).toBe(0.25);
    expect(lampOpacity(250)).toBe(1);
    expect(lampOpacity(Number.NaN)).toBe(0.25);
  });
});
