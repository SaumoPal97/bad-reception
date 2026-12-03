import { describe, expect, it } from 'vitest';
import { checkCurve } from '../../../src/content/shared/curve';
import { readingForSignal } from '../../../src/content/shared/reading';
import {
  TV_KNOTS,
  TV_MAX,
  TV_QUANTITIES,
  tvLook,
  type TvLook,
  type TvQuantity,
} from '../../../src/content/tv/look';
import { STAGE_MIDPOINTS } from '../arbitraries';

/** Slack for rounding when a difference is computed from decimal knot values. */
const SLACK = 1e-12;

const MODES: ['normal' | 'calm', boolean][] = [
  ['normal', false],
  ['calm', true],
];

function lookAt(signal: number, calm: boolean): TvLook {
  return tvLook(readingForSignal(signal), calm);
}

/** How much worse `lower` is than `higher` in a quantity, as a fraction of its maximum. */
function rise(lower: TvLook, higher: TvLook, q: TvQuantity): number {
  return (lower[q] - higher[q]) / TV_MAX[q];
}

/** The adjacent Stage_Midpoint pairs, higher signal first. */
const MIDPOINT_PAIRS: [number, number][] = [
  [90, 70],
  [70, 50],
  [50, 30],
  [30, 10],
  [10, 0],
];

describe('TV_KNOTS', () => {
  for (const [mode] of MODES) {
    it.each(TV_QUANTITIES)(`the ${mode} %s curve passes checkCurve`, (q) => {
      expect(checkCurve(TV_KNOTS[mode][q])).toEqual([]);
    });
  }
});

describe('TV_MAX', () => {
  it.each(TV_QUANTITIES)('%s has a maximum above 0', (q) => {
    expect(TV_MAX[q]).toBeGreaterThan(0);
  });

  it('has a key for every quantity and no others', () => {
    expect(Object.keys(TV_MAX).sort()).toEqual([...TV_QUANTITIES].sort());
  });
});

describe('tvLook stage distinctness', () => {
  for (const [mode, calm] of MODES) {
    it.each(MIDPOINT_PAIRS)(
      `in ${mode} mode, %s to %s worsens a quantity by 0.15 or flips testCard`,
      (high, low) => {
        const a = lookAt(high, calm);
        const b = lookAt(low, calm);
        const rises = TV_QUANTITIES.map((q) => rise(b, a, q));
        const distinct = rises.some((r) => r >= 0.15 - SLACK) || a.testCard !== b.testCard;
        expect(distinct).toBe(true);
      },
    );
  }

  /** The quantity the design names for each pair, with its values at the two midpoints. */
  const NAMED: [boolean, number, number, TvQuantity, number, number][] = [
    [false, 90, 70, 'vignette', 0, 0.25],
    [false, 70, 50, 'vignette', 0.25, 0.6],
    [false, 50, 30, 'snow', 0.25, 0.65],
    [false, 50, 30, 'hissLevel', 0, 0.3],
    [false, 30, 10, 'snow', 0.65, 0.85],
    [false, 30, 10, 'staticShare', 0, 0.65],
    [true, 90, 70, 'vignette', 0, 0.25],
    [true, 70, 50, 'vignette', 0.25, 0.6],
    [true, 50, 30, 'desaturation', 0.325, 0.575],
    [true, 30, 10, 'desaturation', 0.575, 0.8],
  ];

  it.each(NAMED)('calm %s: %s to %s in %s goes %s to %s', (calm, high, low, q, from, to) => {
    expect(lookAt(high, calm)[q]).toBeCloseTo(from, 12);
    expect(lookAt(low, calm)[q]).toBeCloseTo(to, 12);
  });

  it.each(MODES)('in %s mode, 10 to 0 turns the Test_Card on', (_mode, calm) => {
    expect(lookAt(10, calm).testCard).toBe(false);
    expect(lookAt(0, calm).testCard).toBe(true);
  });
});

describe('tvLook values', () => {
  it('gives snow 0.075 at 70, 0.25 at 50, 0.35 at 40, 0.65 at 30, 0.8 at 20 and 0.9 at 0', () => {
    expect(lookAt(70, false).snow).toBeCloseTo(0.075, 12);
    expect(lookAt(50, false).snow).toBeCloseTo(0.25, 12);
    expect(lookAt(40, false).snow).toBeCloseTo(0.35, 12);
    expect(lookAt(30, false).snow).toBeCloseTo(0.65, 12);
    expect(lookAt(20, false).snow).toBeCloseTo(0.8, 12);
    expect(lookAt(0, false).snow).toBeCloseTo(0.9, 12);
  });

  it.each(MODES)('in %s mode, is untouched at stage 0', (_mode, calm) => {
    for (const signal of [100, 90, 80]) {
      const look = lookAt(signal, calm);
      expect(look.testCard).toBe(false);
      for (const q of TV_QUANTITIES) {
        expect(look[q]).toBe(0);
      }
    }
  });

  it('zeroes the Animated_Quantities in calm mode', () => {
    const animated: TvQuantity[] = [
      'snow',
      'ghostStrength',
      'rollRate',
      'staticShare',
      'figureRate',
    ];
    for (const signal of STAGE_MIDPOINTS) {
      const look = lookAt(signal, true);
      for (const q of animated) {
        expect(look[q]).toBe(0);
      }
    }
  });

  it('reads only the signal, treating NaN as 100', () => {
    expect(tvLook({ signal: 50, stage: 5, stageProgress: 1 }, false)).toEqual(lookAt(50, false));
    expect(tvLook({ signal: 0, stage: 0, stageProgress: 0 }, false).testCard).toBe(true);
    expect(tvLook({ signal: NaN, stage: 4, stageProgress: 0.5 }, false)).toEqual(
      lookAt(100, false),
    );
  });
});
