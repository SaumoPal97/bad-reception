import { describe, expect, it } from 'vitest';
import { checkCurve, curveAt, type Curve } from '../../../src/content/shared/curve';

/** The TV snow curve from the design. */
const SNOW: Curve = [
  { signal: 80, fraction: 0 },
  { signal: 60, fraction: 0.15 },
  { signal: 40, fraction: 0.35 },
  { signal: 20, fraction: 0.6 },
  { signal: 0, fraction: 0.75 },
];

/** A curve whose last knot is above 0. */
const ROLL: Curve = [
  { signal: 40, fraction: 0 },
  { signal: 20, fraction: 0.5 },
];

function kinds(curve: Curve): readonly string[] {
  return checkCurve(curve).map((p) => p.kind);
}

describe('curveAt', () => {
  it.each([
    [80, 0],
    [60, 0.15],
    [40, 0.35],
    [20, 0.6],
    [0, 0.75],
  ])('gives the knot fraction exactly at signal %s', (signal, fraction) => {
    expect(curveAt(SNOW, signal)).toBe(fraction);
  });

  it('interpolates linearly between knots', () => {
    expect(curveAt(SNOW, 70)).toBeCloseTo(0.075, 12);
    expect(curveAt(SNOW, 30)).toBeCloseTo(0.475, 12);
    expect(curveAt(ROLL, 30)).toBeCloseTo(0.25, 12);
  });

  it('is flat above the first knot, up to and past 100', () => {
    expect(curveAt(SNOW, 90)).toBe(0);
    expect(curveAt(SNOW, 100)).toBe(0);
    expect(curveAt(SNOW, 250)).toBe(0);
    expect(curveAt(SNOW, Infinity)).toBe(0);
    expect(curveAt(ROLL, 60)).toBe(0);
  });

  it('is flat below the last knot, down to and past 0', () => {
    expect(curveAt(ROLL, 10)).toBe(0.5);
    expect(curveAt(ROLL, 0)).toBe(0.5);
    expect(curveAt(ROLL, -5)).toBe(0.5);
    expect(curveAt(ROLL, -Infinity)).toBe(0.5);
  });

  it('treats NaN as signal 100', () => {
    const high: Curve = [
      { signal: 80, fraction: 0.2 },
      { signal: 0, fraction: 1 },
    ];
    expect(curveAt(high, NaN)).toBe(curveAt(high, 100));
    expect(curveAt(SNOW, NaN)).toBe(curveAt(SNOW, 100));
  });

  it('gives 0 for an empty curve and does not throw for a malformed one', () => {
    expect(curveAt([], 50)).toBe(0);
    const broken: Curve = [
      { signal: NaN, fraction: NaN },
      { signal: Infinity, fraction: 2 },
    ];
    expect(() => curveAt(broken, 50)).not.toThrow();
    const value = curveAt(broken, 50);
    expect(value).toBeGreaterThanOrEqual(0);
    expect(value).toBeLessThanOrEqual(1);
  });
});

describe('checkCurve', () => {
  it('accepts the design snow curve and a curve ending above 0', () => {
    expect(checkCurve(SNOW)).toEqual([]);
    expect(checkCurve(ROLL)).toEqual([]);
  });

  it('reports a falling fraction', () => {
    const falling: Curve = [
      { signal: 80, fraction: 0 },
      { signal: 60, fraction: 0.5 },
      { signal: 40, fraction: 0.4 },
    ];
    expect(kinds(falling)).toContain('fraction-falls');
  });

  it('reports a slope above the Continuity_Step', () => {
    const steep: Curve = [
      { signal: 80, fraction: 0 },
      { signal: 75, fraction: 0.6 },
    ];
    expect(kinds(steep)).toContain('too-steep');
  });

  it('reports a first knot above 80', () => {
    const high: Curve = [
      { signal: 90, fraction: 0 },
      { signal: 70, fraction: 0.5 },
    ];
    expect(kinds(high)).toContain('first-knot-high');
  });

  it('reports unordered signals, out-of-range fractions and a non-zero start', () => {
    const bad: Curve = [
      { signal: 60, fraction: 0.1 },
      { signal: 60, fraction: 0.2 },
      { signal: 40, fraction: 1.5 },
    ];
    const found = kinds(bad);
    expect(found).toContain('first-fraction');
    expect(found).toContain('signal-order');
    expect(found).toContain('fraction-range');
  });

  it('reports an empty curve', () => {
    expect(kinds([])).toContain('empty');
  });
});
