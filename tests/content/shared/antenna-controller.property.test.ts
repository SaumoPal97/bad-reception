import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  startAntenna,
  targetSignal,
  useControl,
  type AntennaController,
} from '../../../src/content/shared/antenna-controller';
import { EASE_MS } from '../../../src/content/shared/displayed';
import { FIRST_BURST_MS, freshState, useAntenna, type StoredState } from '../../../src/engine';
import { PROPERTY_RUNS, consistentReadingArb, signalArb, useSequenceArb } from '../arbitraries';

/** Freezes an object and everything reachable from it, so any write in strict mode throws. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value) as unknown[]) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

/** Whether the Burst of `c` runs at `nowMs`, written out independently of the controller. */
function burstRunsAt(c: AntennaController, nowMs: number): boolean {
  return c.burst !== null && c.burst.startMs <= nowMs && nowMs < c.burst.endMs;
}

describe('antenna controller properties', () => {
  // Feature: reception-effects, Property 15: Bursts shrink and never touch the signal
  // For any sequence of control uses at non-decreasing times in one Visit, starting from
  // startAntenna(): a use while a Burst is running leaves the controller unchanged; every other
  // use advances the engine's AntennaState exactly as useAntenna does; every Burst with a
  // non-zero length is strictly shorter than the Burst before it; and the controller's
  // functions take and return no Stored_State and no live signal value other than the one
  // passed in, so the same live reading passed before and after any uses is unchanged.
  // Validates: Requirements 9.1, 9.2, 9.6, 9.7
  it('Property 15: Bursts shrink and never touch the signal', () => {
    fc.assert(
      fc.property(
        useSequenceArb,
        consistentReadingArb,
        signalArb,
        (times, liveReading, storedSignal) => {
          const stored: StoredState = deepFreeze({ ...freshState(0), signal: storedSignal });
          const storedBefore = structuredClone(stored);
          const reading = deepFreeze({ ...liveReading });
          const readingBefore = structuredClone(reading);

          const start = deepFreeze(startAntenna());
          let c: AntennaController = start;
          let lastBurstMs: number | null = null;
          let reachedZero = false;
          let counted = 0;

          for (const t of times) {
            const next = deepFreeze(useControl(c, t));
            expect(Object.keys(next).sort()).toEqual(['antenna', 'burst']);

            if (burstRunsAt(c, t)) {
              expect(next).toBe(c);
            } else {
              const use = useAntenna(c.antenna);
              expect(next.antenna).toEqual(use.state);
              if (counted === 0) {
                expect(use.burstMs).toBe(FIRST_BURST_MS);
              }
              counted += 1;

              if (use.burstMs > 0) {
                expect(reachedZero).toBe(false);
                if (lastBurstMs !== null) {
                  expect(use.burstMs).toBeLessThan(lastBurstMs);
                }
                lastBurstMs = use.burstMs;
                expect(next.burst).toEqual({ startMs: t, endMs: t + use.burstMs });
              } else {
                expect(use.burstMs).toBe(0);
                reachedZero = true;
                expect(next.burst).toBe(c.burst);
              }
            }

            const target = targetSignal(next, reading.signal, t);
            expect(target).toBeGreaterThanOrEqual(0);
            expect(target).toBeLessThanOrEqual(100);
            c = next;
          }

          const idleMs = c.burst === null ? 0 : c.burst.endMs + EASE_MS;
          const before = targetSignal(start, reading.signal, idleMs);
          const after = targetSignal(c, reading.signal, idleMs);
          expect(after).toBe(before);
          expect(after).toBe(targetSignal(startAntenna(), reading.signal, idleMs));

          expect(stored).toEqual(storedBefore);
          expect(reading).toEqual(readingBefore);
          expect(start).toEqual(startAntenna());
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
