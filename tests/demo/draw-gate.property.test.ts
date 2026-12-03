import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BROADCAST_MIN_INTERVAL_MS,
  STILL_REFRESH_MS,
  shouldDrawBroadcast,
} from '../../src/demo/draw-gate';
import { PROPERTY_RUNS } from './arbitraries';

/** One 60 Hz animation frame. */
const FRAME_MS = 1000 / 60;

/** The number of draws a half-open 1000 ms window may hold. */
const MAX_DRAWS_PER_SECOND = 30;

/**
 * Slack for the window check, in ms. The gate compares `now - last` in floating point, so
 * a computed gap of BROADCAST_MIN_INTERVAL_MS can stand for a true gap up to half an ulp
 * (2^-48, about 3.6e-15 ms) smaller, and 30 such gaps could in principle come out about
 * 1.1e-13 ms short of 1000 ms; the span subtraction in the check rounds by at most
 * another 2^-43 (about 1.1e-13 ms). In practice the gaps are exact (Sterbenz) away from
 * zero, and fl(1000 / 30) is about 2.4e-15 ms above 100 / 3, so the span reaches 1000 ms.
 * 1e-9 ms covers the rounding with a wide margin and is far too small to hide a real
 * 31st draw: that needs a whole gap of about 33 ms to go missing.
 */
const WINDOW_TOLERANCE_MS = 1e-9;

/** How the next frame time moves: by an amount from the last finite time, or to any value. */
type FrameMove = { readonly by: number } | { readonly at: number };

const frameMoveArb: fc.Arbitrary<FrameMove> = fc.oneof(
  {
    weight: 8,
    arbitrary: fc
      .constantFrom(FRAME_MS, 16.67, 16.6, 16.7, 1000 / 120, 1000 / 144)
      .map((by) => ({ by })),
  },
  { weight: 3, arbitrary: fc.double({ min: 0, max: 40, noNaN: true }).map((by) => ({ by })) },
  {
    weight: 2,
    arbitrary: fc
      .constantFrom(
        BROADCAST_MIN_INTERVAL_MS,
        BROADCAST_MIN_INTERVAL_MS - 1e-12,
        BROADCAST_MIN_INTERVAL_MS + 1e-12,
        33.33,
        33.34,
        999.999,
        STILL_REFRESH_MS,
        1000.001,
      )
      .map((by) => ({ by })),
  },
  { weight: 2, arbitrary: fc.constant({ by: 0 }) },
  {
    weight: 1,
    arbitrary: fc.double({ min: -1e6, max: -1e-9, noNaN: true }).map((by) => ({ by })),
  },
  {
    weight: 1,
    arbitrary: fc.double({ min: 250, max: 3_600_000, noNaN: true }).map((by) => ({ by })),
  },
  { weight: 1, arbitrary: fc.constantFrom(NaN, Infinity, -Infinity).map((at) => ({ at })) },
  { weight: 1, arbitrary: fc.double().map((at) => ({ at })) },
);

/** A first frame time: near zero (where subtraction is inexact), large, or any double. */
const startArb: fc.Arbitrary<number> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc.constantFrom(0, -0, 16.7, -50, 1e-300, -1e-300, 1_000_000, 1e12, 2 ** 52),
  },
  { weight: 3, arbitrary: fc.double({ min: -1e12, max: 1e12, noNaN: true }) },
  { weight: 1, arbitrary: fc.double() },
);

/** Mixed frames: realistic steps, repeats, backwards jumps, long gaps, NaN and ±Infinity. */
const mixedTimesArb: fc.Arbitrary<readonly number[]> = fc
  .record({ startMs: startArb, moves: fc.array(frameMoveArb, { maxLength: 240 }) })
  .map(({ startMs, moves }) => {
    let baseMs = startMs;
    const times: number[] = [startMs];
    for (const move of moves) {
      const nowMs = 'by' in move ? baseMs + move.by : move.at;
      if (Number.isFinite(nowMs)) baseMs = nowMs;
      times.push(nowMs);
    }
    return times;
  });

/** A steady display: one refresh step added up frame after frame, as rAF times are. */
const steadyTimesArb: fc.Arbitrary<readonly number[]> = fc
  .record({
    startMs: startArb,
    stepMs: fc.constantFrom(
      FRAME_MS,
      1000 / 120,
      1000 / 144,
      16.67,
      BROADCAST_MIN_INTERVAL_MS,
      BROADCAST_MIN_INTERVAL_MS / 2,
    ),
    count: fc.integer({ min: 0, max: 400 }),
  })
  .map(({ startMs, stepMs, count }) => {
    const times: number[] = [];
    let nowMs = startMs;
    for (let i = 0; i < count; i += 1) {
      times.push(nowMs);
      nowMs += stepMs;
    }
    return times;
  });

const frameTimesArb: fc.Arbitrary<readonly number[]> = fc.oneof(mixedTimesArb, steadyTimesArb);

/** Runs the gate over the frames, recording each accepted time as the new last draw. */
function drawTimes(times: readonly number[], calm: boolean): number[] {
  let lastDrawMs: number | null = null;
  const draws: number[] = [];
  for (const nowMs of times) {
    if (shouldDrawBroadcast(lastDrawMs, nowMs, calm)) {
      draws.push(nowMs);
      lastDrawMs = nowMs;
    }
  }
  return draws;
}

describe('Property 14: The Broadcast is drawn at most 30 times a second', () => {
  // Feature: try-it-page, Property 14: The Broadcast is drawn at most 30 times a second
  // **Validates: Requirements 10.10, 19.1**
  it('draws at finite times, the interval apart, at most 30 per 1000 ms', () => {
    fc.assert(
      fc.property(frameTimesArb, fc.boolean(), (times, calm) => {
        const draws = drawTimes(times, calm);

        // At most one draw per frame, and only on finite frames.
        expect(draws.length).toBeLessThanOrEqual(times.filter(Number.isFinite).length);
        for (const d of draws) expect(Number.isFinite(d)).toBe(true);

        for (let i = 1; i < draws.length; i += 1) {
          const prev = draws[i - 1] as number;
          const next = draws[i] as number;
          expect(next).toBeGreaterThan(prev);
          // The same computation as the gate: `now - last`, not `last + interval <= now`.
          const gap = next - prev;
          expect(gap).toBeGreaterThanOrEqual(BROADCAST_MIN_INTERVAL_MS);
          if (calm) expect(gap).toBeGreaterThanOrEqual(STILL_REFRESH_MS);
        }

        // A half-open window [a, a + 1000) holds 31 draws exactly when some draw and the
        // one 30 after it are less than 1000 ms apart (slide a to the earlier draw).
        for (let i = 0; i + MAX_DRAWS_PER_SECOND < draws.length; i += 1) {
          const span = (draws[i + MAX_DRAWS_PER_SECOND] as number) - (draws[i] as number);
          expect(span).toBeGreaterThanOrEqual(1000 - WINDOW_TOLERANCE_MS);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
