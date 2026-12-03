import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { relativeLuminance } from '../../../src/content/shared/colour';
import {
  NOISE_GREY_MAX,
  NOISE_GREY_MIN,
  NOISE_LUMINANCE_CAP,
  NOISE_MAX_HEIGHT,
  NOISE_MAX_WIDTH,
  noiseFrame,
  type FigureMask,
} from '../../../src/content/shared/noise';
import { NOISE_TICK_MS, noiseTick } from '../../../src/content/shared/schedule';
import { PROPERTY_RUNS, seedArb, timeArb } from '../arbitraries';

/** The most Noise_Frames that may be drawn in any 1000 ms window (Requirement 7.4). */
const MAX_NEW_FRAMES_PER_SECOND = 12;

/** Any Seed: 32-bit seeds, plus fractional, negative, huge and non-finite numbers. */
const anySeedArb: fc.Arbitrary<number> = fc.oneof(
  seedArb,
  fc.double(),
  fc.constantFrom(NaN, Infinity, -Infinity, -1, -0, 2 ** 53),
);

/** Any frame index: small and large whole numbers, fractions, negatives and non-finite values. */
const indexArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 1000 }),
  fc.integer({ min: 0, max: 2 ** 40 }),
  fc.double(),
  fc.constantFrom(NaN, Infinity, -Infinity, -1, -0),
);

/**
 * A requested width: mostly small so 200 runs stay fast, plus the limit, just past it,
 * far past it, fractions, 0, negatives and non-finite values.
 */
const widthArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 6, arbitrary: fc.integer({ min: -8, max: 64 }) },
  { weight: 2, arbitrary: fc.double({ min: -8, max: 64, noNaN: true }) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(
      0,
      -0,
      -1,
      0.5,
      NOISE_MAX_WIDTH - 1,
      NOISE_MAX_WIDTH,
      NOISE_MAX_WIDTH + 1,
      NOISE_MAX_WIDTH + 0.7,
      10_000,
      1e12,
      NaN,
      Infinity,
      -Infinity,
    ),
  },
);

/** A requested height, built like `widthArb` around NOISE_MAX_HEIGHT. */
const heightArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 6, arbitrary: fc.integer({ min: -8, max: 48 }) },
  { weight: 2, arbitrary: fc.double({ min: -8, max: 48, noNaN: true }) },
  {
    weight: 2,
    arbitrary: fc.constantFrom(
      0,
      -0,
      -1,
      0.5,
      NOISE_MAX_HEIGHT - 1,
      NOISE_MAX_HEIGHT,
      NOISE_MAX_HEIGHT + 1,
      NOISE_MAX_HEIGHT + 0.7,
      10_000,
      1e12,
      NaN,
      Infinity,
      -Infinity,
    ),
  },
);

/** A FigureMask field: usual fractions, values outside 0..1, and a few unusable numbers. */
const fractionArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 6, arbitrary: fc.double({ min: 0, max: 1, noNaN: true }) },
  { weight: 2, arbitrary: fc.double({ min: -1, max: 2, noNaN: true }) },
  { weight: 1, arbitrary: fc.constantFrom(0, 1, 0.5, -0, NaN, Infinity, -Infinity) },
);

/** A head scale: usual fractions of the height, oversized, 0, negative and unusable values. */
const scaleArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 6, arbitrary: fc.double({ min: 0.05, max: 1, noNaN: true }) },
  { weight: 2, arbitrary: fc.double({ min: -1, max: 4, noNaN: true }) },
  { weight: 1, arbitrary: fc.constantFrom(0, 1, 1e-9, -0, 100, NaN, Infinity, -Infinity) },
);

/** No figure, or a FigureMask built from plain numbers. */
const figureArb: fc.Arbitrary<FigureMask | null> = fc.oneof(
  fc.constant(null),
  fc.record({ cx: fractionArb, cy: fractionArb, scale: scaleArb }),
);

/** The Relative_Luminance of the grey with sRGB code `v` on every channel. */
function greyLuminance(v: number): number {
  return relativeLuminance({ r: v, g: v, b: v });
}

describe('Property 11: Noise stays dim, grey, small and slow', () => {
  // Feature: reception-effects, Property 11: Noise stays dim, grey, small and slow
  // Validates: Requirements 3.7, 7.3, 7.4, 7.6, 25.1
  it('gives at most 320 × 180 opaque grey pixels with a luminance range within the cap', () => {
    fc.assert(
      fc.property(
        anySeedArb,
        indexArb,
        widthArb,
        heightArb,
        figureArb,
        (seed, index, width, height, figure) => {
          const frame = noiseFrame(seed, index, width, height, figure);

          expect(Number.isInteger(frame.width)).toBe(true);
          expect(Number.isInteger(frame.height)).toBe(true);
          expect(frame.width).toBeGreaterThanOrEqual(0);
          expect(frame.height).toBeGreaterThanOrEqual(0);
          expect(frame.width).toBeLessThanOrEqual(NOISE_MAX_WIDTH);
          expect(frame.height).toBeLessThanOrEqual(NOISE_MAX_HEIGHT);
          expect(frame.data.length).toBe(frame.width * frame.height * 4);

          // Scan once, recording the first bad pixel rather than asserting per pixel.
          let minGrey = 255;
          let maxGrey = 0;
          let badPixel = -1;
          const { data } = frame;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i] ?? -1;
            const g = data[i + 1] ?? -1;
            const b = data[i + 2] ?? -1;
            const a = data[i + 3] ?? -1;
            if (r !== g || g !== b || a !== 255) {
              badPixel = i / 4;
              break;
            }
            if (r < minGrey) minGrey = r;
            if (r > maxGrey) maxGrey = r;
          }
          expect(badPixel).toBe(-1);

          if (data.length > 0) {
            expect(minGrey).toBeGreaterThanOrEqual(NOISE_GREY_MIN);
            expect(maxGrey).toBeLessThanOrEqual(NOISE_GREY_MAX);
            // Every pixel is a grey, and a grey's luminance rises with its code, so the
            // frame's luminance range is the luminance of its brightest grey minus its darkest.
            const range = greyLuminance(maxGrey) - greyLuminance(minGrey);
            expect(range).toBeLessThanOrEqual(NOISE_LUMINANCE_CAP);
          }
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('noiseTick takes at most 13 distinct values on any closed 1000 ms window', () => {
    fc.assert(
      fc.property(timeArb, (startMs) => {
        const endMs = startMs + 1000;
        const ticks = new Set<number>();
        // Every whole-millisecond step through the window, both ends included.
        for (let step = 0; step <= 1000; step += 1) ticks.add(noiseTick(startMs + step));
        ticks.add(noiseTick(endMs));
        // Every tick boundary inside the window, where a new value may begin.
        if (Number.isFinite(startMs)) {
          const first = Math.ceil(Math.max(0, startMs) / NOISE_TICK_MS);
          for (let k = first; k * NOISE_TICK_MS <= endMs; k += 1) {
            ticks.add(noiseTick(k * NOISE_TICK_MS));
          }
        }
        expect(ticks.size).toBeLessThanOrEqual(MAX_NEW_FRAMES_PER_SECOND + 1);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
