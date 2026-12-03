import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  HOLD_MS,
  MAX_CLOCK_STEP_MS,
  playbackAt,
  playbackTimes,
  startPlaybackClock,
  stepPlaybackClock,
  type PlaybackClock,
  type PlaybackPhase,
  type PlaybackSample,
} from '../../src/demo/playback';
import { advanceSignal, type EngineConfig } from '../../src/engine';
import { PROPERTY_RUNS, clockArb, frameSequenceArb, validConfigArb } from './arbitraries';

/** A valid configuration with a Playback_Clock reading whose boundaries follow it. */
const configAndClockArb: fc.Arbitrary<readonly [EngineConfig, number]> = validConfigArb.chain(
  (config) => clockArb(config).map((t) => [config, t] as const),
);

/**
 * The expected sample, written from Property 3 in design.md: a negative, -0 or NaN
 * reading counts as 0; +Infinity is at or after totalMs (including totalMs = Infinity
 * when the refill rate is 0), so it is `done`.
 */
function expectedSample(config: EngineConfig, clockMs: number): PlaybackSample {
  const t = Number.isNaN(clockMs) || clockMs <= 0 ? 0 : clockMs;
  const times = playbackTimes(config);
  if (t >= times.totalMs) {
    return { signal: 100, phase: 'done' };
  }
  if (t < times.drainMs) {
    return {
      signal: advanceSignal(
        { signal: 100, context: 'passive', elapsedMs: t, demoMode: true },
        config,
      ),
      phase: 'drain',
    };
  }
  if (t < times.holdEndMs) {
    return { signal: 0, phase: 'hold' };
  }
  return {
    signal: advanceSignal(
      { signal: 0, context: 'away', elapsedMs: t - times.holdEndMs, demoMode: true },
      config,
    ),
    phase: 'refill',
  };
}

/** The order phases occur in, for comparing two samples. */
const PHASE_ORDER: Readonly<Record<PlaybackPhase, number>> = {
  drain: 0,
  hold: 1,
  refill: 2,
  done: 3,
};

/** A finite Playback_Clock reading of at least 0 (Property 4 covers only these). */
function finiteClockArb(config: EngineConfig): fc.Arbitrary<number> {
  return clockArb(config).filter((t) => Number.isFinite(t) && t >= 0);
}

/** A valid configuration with two finite readings t1 <= t2 and a reading at or after totalMs. */
const monotonicityArb: fc.Arbitrary<readonly [EngineConfig, number, number, number | null]> =
  validConfigArb.chain((config) => {
    const totalMs = playbackTimes(config).totalMs;
    const afterEndArb: fc.Arbitrary<number | null> = Number.isFinite(totalMs)
      ? fc
          .oneof(
            fc.constant(0),
            fc.double({ min: 0, max: 1e-6, noNaN: true }),
            fc.double({ min: 0, max: Number.MAX_VALUE, noNaN: true }),
            fc.constant(Infinity),
          )
          .map((d) => totalMs + d)
      : fc.constant(null);
    return fc
      .tuple(finiteClockArb(config), finiteClockArb(config), afterEndArb)
      .map(([a, b, after]) => [config, Math.min(a, b), Math.max(a, b), after] as const);
  });

describe('playback properties', () => {
  // Feature: try-it-page, Property 3: Decay playback follows the engine and is total
  // **Validates: Requirements 8.1, 8.2, 8.3, 8.6**
  it('Property 3: decay playback follows the engine and is total', () => {
    fc.assert(
      fc.property(configAndClockArb, ([config, clockMs]) => {
        const sample = playbackAt(config, clockMs);

        expect(Number.isFinite(sample.signal)).toBe(true);
        expect(sample.signal).toBeGreaterThanOrEqual(0);
        expect(sample.signal).toBeLessThanOrEqual(100);
        expect(sample).toEqual(expectedSample(config, clockMs));

        // A negative or NaN reading is treated as 0.
        if (Number.isNaN(clockMs) || clockMs < 0) {
          expect(sample).toEqual(playbackAt(config, 0));
        }

        expect(playbackAt(config, 0)).toEqual({ signal: 100, phase: 'drain' });

        // The Hold_Duration is 8000 ms (up to rounding of drainMs + HOLD_MS).
        const times = playbackTimes(config);
        expect(HOLD_MS).toBe(8000);
        expect(Number.isFinite(times.drainMs)).toBe(true);
        expect(times.drainMs).toBeGreaterThan(0);
        expect(Math.abs(times.holdEndMs - times.drainMs - HOLD_MS)).toBeLessThanOrEqual(
          times.holdEndMs * Number.EPSILON,
        );
        if (config.awayRefillPerMinute === 0) {
          expect(times.totalMs).toBe(Infinity);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 4: Decay playback never runs backwards and ends within its duration
  // **Validates: Requirements 8.2, 8.4, 8.5, 8.8**
  it('Property 4: decay playback never runs backwards and ends within its duration', () => {
    fc.assert(
      fc.property(monotonicityArb, ([config, t1, t2, afterEndMs]) => {
        const s1 = playbackAt(config, t1);
        const s2 = playbackAt(config, t2);

        // The phase only moves forwards in the order drain, hold, refill, done.
        expect(PHASE_ORDER[s2.phase]).toBeGreaterThanOrEqual(PHASE_ORDER[s1.phase]);

        if (s1.phase === 'drain' && s2.phase === 'drain') {
          expect(s2.signal).toBeLessThanOrEqual(s1.signal);
        }
        if (s1.phase === 'refill' && s2.phase === 'refill') {
          expect(s2.signal).toBeGreaterThanOrEqual(s1.signal);
        }

        // totalMs is Drain_Duration + 8000 ms + Refill_Duration.
        const times = playbackTimes(config);
        const refillRaw =
          config.awayRefillPerMinute > 0
            ? (100 * 60_000) / (config.awayRefillPerMinute * config.demoMultiplier)
            : Infinity;
        const refillMs = Number.isFinite(refillRaw) ? refillRaw : Infinity;
        expect(times.totalMs).toBe(times.drainMs + HOLD_MS + refillMs);

        // Every reading at or after totalMs is done with signal 100.
        if (afterEndMs !== null) {
          expect(afterEndMs).toBeGreaterThanOrEqual(times.totalMs);
          expect(playbackAt(config, afterEndMs)).toEqual({ signal: 100, phase: 'done' });
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 5: The Playback_Clock counts only visible time
  // **Validates: Requirements 8.11, 19.2, 19.3**
  it('Property 5: the Playback_Clock counts only visible time', () => {
    fc.assert(
      fc.property(frameSequenceArb, (calls) => {
        let clock: PlaybackClock = startPlaybackClock();
        expect(clock).toEqual({ elapsedMs: 0, lastFrameMs: null });

        // The nowMs of the previous call when it was visible and finite. null at the
        // start, after a hidden call and after a non-finite nowMs, when the next visible
        // call must add nothing.
        let previousMs: number | null = null;

        for (const { nowMs, visible } of calls) {
          const before = { ...clock };
          const next = stepPlaybackClock(clock, nowMs, visible);

          // The input clock is never mutated.
          expect(clock).toEqual(before);

          // elapsedMs stays finite, never negative and never decreasing, and one call
          // adds at most MAX_CLOCK_STEP_MS (compared as sums to avoid rounding noise).
          expect(Number.isFinite(next.elapsedMs)).toBe(true);
          expect(next.elapsedMs).toBeGreaterThanOrEqual(0);
          expect(next.elapsedMs).toBeGreaterThanOrEqual(clock.elapsedMs);
          expect(next.elapsedMs).toBeLessThanOrEqual(clock.elapsedMs + MAX_CLOCK_STEP_MS);

          if (!visible || !Number.isFinite(nowMs)) {
            // A hidden call or a non-finite time adds nothing.
            expect(next.elapsedMs).toBe(clock.elapsedMs);
            previousMs = null;
          } else if (previousMs === null || nowMs < previousMs) {
            // The first visible call at the start, after a hidden call or a non-finite
            // time, and a backwards time, add nothing.
            expect(next.elapsedMs).toBe(clock.elapsedMs);
            previousMs = nowMs;
          } else {
            // Otherwise the visible time since the previous frame counts, capped.
            expect(next.elapsedMs).toBe(
              clock.elapsedMs + Math.min(nowMs - previousMs, MAX_CLOCK_STEP_MS),
            );
            previousMs = nowMs;
          }

          clock = next;
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
