import { describe, expect, it } from 'vitest';
import {
  blockSizePx,
  PHONE_KNOTS,
  PHONE_MAX,
  phoneLook,
  type PhoneCurveQuantity,
  type PhoneLook,
} from '../../../src/content/phone/look';
import { checkCurve, type Curve } from '../../../src/content/shared/curve';
import { readingForSignal } from '../../../src/content/shared/reading';

const CURVE_QUANTITIES: readonly PhoneCurveQuantity[] = [
  'pixelation',
  'monochrome',
  'revealMs',
  'searchingShare',
  'blur',
  'desaturation',
  'dimming',
  'grain',
];

const MIN_STAGE_STEP = 0.15;

function lookAt(signal: number, calm: boolean): PhoneLook {
  return phoneLook(readingForSignal(signal), calm);
}

/** The quantities in which `lower` is worse than `higher` by at least 0.15 of maximum. */
function distinctBy(higher: PhoneLook, lower: PhoneLook): readonly string[] {
  const found: string[] = CURVE_QUANTITIES.filter(
    (q) => (lower[q] - higher[q]) / PHONE_MAX[q] >= MIN_STAGE_STEP,
  );
  if ((higher.bars - lower.bars) / 5 >= MIN_STAGE_STEP) {
    found.push('bars');
  }
  if (lower.noService !== higher.noService) {
    found.push('noService');
  }
  return found;
}

describe('phone knot tables', () => {
  const tables: [string, Curve][] = [];
  for (const [q, curve] of Object.entries(PHONE_KNOTS.normal)) {
    tables.push([`normal ${q}`, curve]);
  }
  for (const [q, curve] of Object.entries(PHONE_KNOTS.calm)) {
    tables.push([`calm ${q}`, curve]);
  }

  it.each(tables)('%s passes checkCurve', (_name, curve) => {
    expect(checkCurve(curve)).toEqual([]);
  });
});

describe('PHONE_MAX', () => {
  it('is above 0 for every numeric key except postDelayMs', () => {
    for (const [key, max] of Object.entries(PHONE_MAX)) {
      if (key !== 'postDelayMs') {
        expect(max, key).toBeGreaterThan(0);
      }
    }
  });
});

describe('phoneLook', () => {
  it.each([
    [100, 5],
    [80, 5],
    [70, 4],
    [50, 3],
    [30, 2],
    [10, 1],
    [0, 0],
  ])('gives signal %s %s bars', (signal, bars) => {
    expect(lookAt(signal, false).bars).toBe(bars);
    expect(lookAt(signal, true).bars).toBe(bars);
  });

  it('shows No Service exactly at stage 5', () => {
    expect(lookAt(0, false).noService).toBe(true);
    expect(lookAt(0, true).noService).toBe(true);
    expect(lookAt(1e-9, false).noService).toBe(false);
    expect(lookAt(100, true).noService).toBe(false);
  });

  it.each([false, true])('is untouched at stage 0 (calm %s)', (calm) => {
    const look = lookAt(80, calm);
    for (const q of CURVE_QUANTITIES) {
      expect(look[q], q).toBe(0);
    }
    expect(look.postDelayMs).toBe(0);
  });

  it('keeps postDelayMs at 0 and the calm Animated_Quantities at 0', () => {
    for (const signal of [70, 30, 10, 0]) {
      expect(lookAt(signal, false).postDelayMs).toBe(0);
      const calm = lookAt(signal, true);
      expect(calm.revealMs).toBe(0);
      expect(calm.searchingShare).toBe(0);
      expect(calm.postDelayMs).toBe(0);
    }
  });

  it('follows the design knots at the stage bounds', () => {
    expect(lookAt(60, false).revealMs).toBeCloseTo(1200, 9);
    expect(lookAt(40, false).pixelation).toBeCloseTo(0.3, 12);
    expect(lookAt(10, false).searchingShare).toBeCloseTo(0.4, 12);
    expect(lookAt(0, true).dimming).toBeCloseTo(0.8, 12);
  });

  it.each([false, true])('shifts to the LCD palette through stage 3 (calm %s)', (calm) => {
    expect(lookAt(40, calm).monochrome).toBe(0);
    expect(lookAt(39, calm).monochrome).toBeCloseTo(0.08, 12);
    expect(lookAt(35, calm).monochrome).toBeCloseTo(0.4, 12);
    expect(lookAt(30, calm).monochrome).toBeCloseTo(0.8, 12);
    expect(lookAt(20, calm).monochrome).toBeCloseTo(0.9, 12);
    expect(lookAt(0, calm).monochrome).toBeCloseTo(1, 12);
  });

  it('reads only the signal, not a mismatched stage', () => {
    const mismatched = { signal: 90, stage: 4, stageProgress: 0.5 } as const;
    expect(phoneLook(mismatched, false)).toEqual(lookAt(90, false));
  });

  describe.each([{ calm: false }, { calm: true }])('midpoints, calm $calm', ({ calm }) => {
    it.each([
      [90, 70],
      [70, 50],
      [50, 30],
      [30, 10],
      [10, 0],
    ])('%s to %s differ by at least 0.15 of maximum through bars', (higher, lower) => {
      const found = distinctBy(lookAt(higher, calm), lookAt(lower, calm));
      expect(found).toContain('bars');
    });
  });
});

describe('blockSizePx', () => {
  it('is 0 at 0, 2 just above 0 and 12 at 1', () => {
    expect(blockSizePx(0)).toBe(0);
    expect(blockSizePx(1e-9)).toBe(2);
    expect(blockSizePx(1)).toBe(12);
  });

  it('gives 0 for NaN and negative values and caps at 12', () => {
    expect(blockSizePx(NaN)).toBe(0);
    expect(blockSizePx(-0.5)).toBe(0);
    expect(blockSizePx(2)).toBe(12);
  });

  it('steps by whole pixels and never shrinks as pixelation grows', () => {
    let previous = blockSizePx(0.01);
    for (let i = 1; i <= 100; i += 1) {
      const size = blockSizePx(i / 100);
      expect(Number.isInteger(size)).toBe(true);
      expect(size - previous).toBeGreaterThanOrEqual(0);
      expect(size - previous).toBeLessThanOrEqual(1);
      previous = size;
    }
  });
});
