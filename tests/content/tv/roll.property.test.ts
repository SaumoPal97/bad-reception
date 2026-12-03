import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ROLL_MS } from '../../../src/content/shared/schedule';
import { rollGeometry } from '../../../src/content/tv/roll';
import { PROPERTY_RUNS } from '../arbitraries';

/** A roll progress in 0..1, with the ends and the middle over-represented. */
const progressArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.constantFrom(0, 1, 0.5, 1 / 4096, 4095 / 4096),
);

/** Two roll progresses in 0..1, the first no later than the second. */
const orderedProgressArb: fc.Arbitrary<readonly [number, number]> = fc
  .tuple(progressArb, progressArb)
  .map(([a, b]): readonly [number, number] => (a <= b ? [a, b] : [b, a]));

/** A picture height above 0: tiny, ordinary screen sizes and very large. */
const heightArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 1e-3, max: 1e7, noNaN: true }),
  fc.constantFrom(1, 180, 360, 480, 720, 1080, 2160),
  fc.double({ min: 1, max: Number.MAX_VALUE / 2, noNaN: true }),
);

/** A Relative_Luminance in 0..1, with black, white and mid grey over-represented. */
const luminanceArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.constantFrom(0, 1, 0.5),
);

/**
 * How many px of the blanking bar are on the Screen. The bar spans rows
 * `offset − barHeight` to `offset` and the Screen spans rows 0 to `height`; every other
 * row of the Screen shows the picture (the copy at `offset` or the copy at
 * `offset − height − barHeight`).
 */
function visibleBar(offset: number, barHeight: number, height: number): number {
  return Math.max(0, Math.min(offset, height) - Math.max(offset - barHeight, 0));
}

describe('Property 12: The roll moves the picture and does not strobe it', () => {
  // Feature: reception-effects, Property 12: The roll moves the picture and does not strobe
  // it (the offset runs from 0 to H + bar and never decreases as the progress grows)
  // Validates: Requirements 3.9, 7.7
  it('gives an offset from 0 to H + bar that never decreases as the progress grows', () => {
    fc.assert(
      fc.property(heightArb, orderedProgressArb, (height, [earlier, later]) => {
        const first = rollGeometry(earlier, height);
        const second = rollGeometry(later, height);
        for (const { offset, barHeight } of [first, second]) {
          expect(Number.isFinite(offset)).toBe(true);
          expect(offset).toBeGreaterThanOrEqual(0);
          expect(offset).toBeLessThanOrEqual(height + barHeight);
        }
        expect(second.offset).toBeGreaterThanOrEqual(first.offset);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 12: The roll moves the picture and does not strobe
  // it (0 at p = 0, H + bar at p = 1, a bar no taller than 0.1 × H, over at least 1000 ms)
  // Validates: Requirements 3.9, 7.7
  it('runs 0 to H + bar over at least 1000 ms with a bar within 0.1 × H', () => {
    expect(ROLL_MS).toBeGreaterThanOrEqual(1000);
    fc.assert(
      fc.property(heightArb, progressArb, (height, progress) => {
        const start = rollGeometry(0, height);
        const end = rollGeometry(1, height);
        expect(start.offset).toBe(0);
        expect(end.offset).toBe(height + end.barHeight);

        const { barHeight } = rollGeometry(progress, height);
        expect(barHeight).toBeGreaterThanOrEqual(0);
        expect(barHeight).toBeLessThanOrEqual(0.1 * height);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 12: The roll moves the picture and does not strobe
  // it (the rolled Screen's mean luminance differs from m by at most 0.1 × |m − b| ≤ 0.2)
  // Validates: Requirements 3.9, 7.7
  it('changes the Screen mean luminance by at most 0.1 × |m − b| ≤ 0.2', () => {
    fc.assert(
      fc.property(
        heightArb,
        progressArb,
        luminanceArb,
        luminanceArb,
        (height, progress, pictureMean, barLuminance) => {
          const { offset, barHeight } = rollGeometry(progress, height);
          const barShare = visibleBar(offset, barHeight, height) / height;
          expect(barShare).toBeLessThanOrEqual(0.1);

          // Every Screen row outside the bar shows a row of the picture, whose mean is m.
          const rolledMean = (1 - barShare) * pictureMean + barShare * barLuminance;
          const change = Math.abs(rolledMean - pictureMean);
          const bound = 0.1 * Math.abs(pictureMean - barLuminance);
          expect(change).toBeLessThanOrEqual(bound + 1e-12);
          expect(change).toBeLessThanOrEqual(0.2);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
