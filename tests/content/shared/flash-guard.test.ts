import { describe, expect, it } from 'vitest';
import {
  FADE_MS,
  GUARD_GAP_MS,
  fadeOpacity,
  guardStep,
  startGuard,
} from '../../../src/content/shared/flash-guard';

describe('guardStep', () => {
  it('holds a change 499 ms after the last and lets it through at 500 ms', () => {
    const shown = guardStep(startGuard(false), true, 1000);
    expect(shown).toEqual({ shown: true, changedAtMs: 1000 });

    const held = guardStep(shown, false, 1499);
    expect(held).toBe(shown);

    const hidden = guardStep(held, false, 1000 + GUARD_GAP_MS);
    expect(hidden).toEqual({ shown: false, changedAtMs: 1500 });
  });

  it('lets the first change of a fresh guard through at once', () => {
    expect(guardStep(startGuard(), true, 0)).toEqual({ shown: true, changedAtMs: 0 });
  });

  it('returns the same guard when the wanted state is already shown', () => {
    const g = startGuard(true);
    expect(guardStep(g, true, 5000)).toBe(g);
  });

  it('holds a change when time runs backwards or is not finite', () => {
    const g = guardStep(startGuard(), true, 10_000);
    expect(guardStep(g, false, 0)).toBe(g);
    expect(guardStep(g, false, -Infinity)).toBe(g);
    expect(guardStep(g, false, Number.NaN)).toBe(g);
    expect(guardStep(g, false, Infinity)).toBe(g);
  });
});

describe('fadeOpacity', () => {
  it('is at 0.5 halfway through a 1000 ms calm fade', () => {
    const g = guardStep(startGuard(false), true, 2000);
    expect(fadeOpacity(g, 2500, 1000)).toBe(0.5);
  });

  it('starts at the old value and ends at the new one after FADE_MS', () => {
    const g = guardStep(startGuard(true), false, 100);
    expect(fadeOpacity(g, 100, FADE_MS)).toBe(1);
    expect(fadeOpacity(g, 100 + FADE_MS, FADE_MS)).toBe(0);
    expect(fadeOpacity(g, 10_000, FADE_MS)).toBe(0);
  });

  it("gives the shown value's opacity for a fresh guard", () => {
    expect(startGuard(true).changedAtMs).toBeNull();
    expect(fadeOpacity(startGuard(true), 0, FADE_MS)).toBe(1);
    expect(fadeOpacity(startGuard(false), 0, FADE_MS)).toBe(0);
    expect(fadeOpacity(startGuard(), 12_345, FADE_MS)).toBe(0);
  });

  it('stays in 0..1 for backwards and non-finite inputs', () => {
    const g = guardStep(startGuard(false), true, 1000);
    const values = [
      fadeOpacity(g, 0, FADE_MS),
      fadeOpacity(g, Number.NaN, FADE_MS),
      fadeOpacity(g, Infinity, FADE_MS),
      fadeOpacity(g, -Infinity, FADE_MS),
      fadeOpacity(g, 1100, Number.NaN),
      fadeOpacity(g, 1100, 0),
      fadeOpacity(g, 1100, -5),
      fadeOpacity(g, 1100, Infinity),
      fadeOpacity({ shown: true, changedAtMs: Number.NaN }, 1100, FADE_MS),
    ];
    for (const v of values) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(fadeOpacity(g, 0, FADE_MS)).toBe(0);
  });
});
