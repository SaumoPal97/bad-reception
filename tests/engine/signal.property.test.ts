import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { advanceSignal } from '../../src/engine/signal';
import {
  MAX_ELAPSED_MS,
  sanitiseSignal,
  type ViewingContext,
} from '../../src/engine/sanitise';
import {
  PROPERTY_RUNS,
  anyContextStringArb,
  anyElapsedMsArb,
  anySignalArb,
  contextArb,
  elapsedMsArb,
  signalArb,
  validConfigArb,
  viewingContextArb,
} from './arbitraries';

const MS_PER_MINUTE = 60_000;
const TOLERANCE = 1e-9;
const runs = { numRuns: PROPERTY_RUNS };

function clamp(value: number): number {
  return Math.min(100, Math.max(0, value));
}

describe('advanceSignal properties', () => {
  // Feature: signal-engine, Property 1: Signal stays in range
  // Validates: Requirements 3.4, 4.2, 4.3, 9.3, 9.5
  it('Property 1: signal stays in range', () => {
    fc.assert(
      fc.property(
        anySignalArb,
        anyContextStringArb,
        anyElapsedMsArb,
        fc.boolean(),
        validConfigArb,
        (signal, context, elapsedMs, demoMode, config) => {
          const result = advanceSignal(
            { signal, context: context as ViewingContext, elapsedMs, demoMode },
            config,
          );
          expect(Number.isFinite(result)).toBe(true);
          expect(result).toBeGreaterThanOrEqual(0);
          expect(result).toBeLessThanOrEqual(100);
        },
      ),
      runs,
    );
  });

  // Feature: signal-engine, Property 2: Time away never lowers the signal
  // Validates: Requirements 3.3, 3.5, 9.4
  it('Property 2: time away never lowers the signal', () => {
    fc.assert(
      fc.property(
        anySignalArb,
        anyElapsedMsArb,
        fc.boolean(),
        validConfigArb,
        anyContextStringArb,
        (signal, elapsedMs, demoMode, config, anyString) => {
          const before = sanitiseSignal(signal);
          const away = advanceSignal({ signal, context: 'away', elapsedMs, demoMode }, config);
          expect(away).toBeGreaterThanOrEqual(before);

          // An unknown context string must behave like 'away'.
          const isKnown = anyString === 'passive' || anyString === 'intentional';
          if (!isKnown) {
            const unknown = advanceSignal(
              { signal, context: anyString as ViewingContext, elapsedMs, demoMode },
              config,
            );
            expect(unknown).toBeGreaterThanOrEqual(before);
          }
        },
      ),
      runs,
    );
  });

  // Feature: signal-engine, Property 3: Viewing never raises the signal
  // Validates: Requirements 3.1, 3.2, 3.6
  it('Property 3: viewing never raises the signal', () => {
    fc.assert(
      fc.property(
        anySignalArb,
        viewingContextArb,
        anyElapsedMsArb,
        fc.boolean(),
        validConfigArb,
        (signal, context, elapsedMs, demoMode, config) => {
          const result = advanceSignal({ signal, context, elapsedMs, demoMode }, config);
          expect(result).toBeLessThanOrEqual(sanitiseSignal(signal));
        },
      ),
      runs,
    );
  });

  // Feature: signal-engine, Property 4: Passive never leaves more than intentional
  // Validates: Requirements 2.2, 3.7
  it('Property 4: passive never leaves more than intentional', () => {
    fc.assert(
      fc.property(
        signalArb,
        anyElapsedMsArb,
        fc.boolean(),
        validConfigArb,
        (signal, elapsedMs, demoMode, config) => {
          const passive = advanceSignal(
            { signal, context: 'passive', elapsedMs, demoMode },
            config,
          );
          const intentional = advanceSignal(
            { signal, context: 'intentional', elapsedMs, demoMode },
            config,
          );
          expect(passive).toBeLessThanOrEqual(intentional);

          // Strictness is only asserted when the rate gap is large enough to
          // survive floating-point rounding and the passive result is unclamped.
          const effectiveMs = effectiveElapsedMs(elapsedMs, demoMode, config.demoMultiplier);
          const minutes = effectiveMs / MS_PER_MINUTE;
          const gap = (config.passiveDrainPerMinute - config.intentionalDrainPerMinute) * minutes;
          const passiveUnclamped = signal - config.passiveDrainPerMinute * minutes;
          if (gap > 1e-6 && passiveUnclamped > 0) {
            expect(passive).toBeLessThan(intentional);
          }
        },
      ),
      runs,
    );
  });

  // Feature: signal-engine, Property 5: Splitting a duration gives the same result
  // Validates: Requirements 4.1, 4.4
  it('Property 5: splitting a duration gives the same result', () => {
    fc.assert(
      fc.property(
        signalArb,
        contextArb,
        fc.boolean(),
        validConfigArb,
        fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 8 }),
        (signal, context, demoMode, config, fractions) => {
          // Keep the scaled total below the 365-day cap so the cap cannot differ between paths.
          const scale = demoMode ? config.demoMultiplier : 1;
          const budget = (MAX_ELAPSED_MS * 0.99) / scale;
          const durations = fractions.map((f) => (f * budget) / fractions.length);
          const total = durations.reduce((sum, d) => sum + d, 0);

          let stepped = signal;
          for (const elapsedMs of durations) {
            stepped = advanceSignal({ signal: stepped, context, elapsedMs, demoMode }, config);
          }
          const single = advanceSignal(
            { signal, context, elapsedMs: total, demoMode },
            config,
          );
          expect(Math.abs(stepped - single)).toBeLessThanOrEqual(TOLERANCE);
        },
      ),
      runs,
    );
  });

  // Feature: signal-engine, Property 6: Drain and refill amounts match the configured rates
  // Validates: Requirements 3.1, 3.2, 3.3, 3.8
  it('Property 6: drain and refill amounts match the configured rates', () => {
    fc.assert(
      fc.property(
        signalArb,
        contextArb,
        validConfigArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        (signal, context, config, fraction) => {
          const rate =
            context === 'passive'
              ? config.passiveDrainPerMinute
              : context === 'intentional'
                ? config.intentionalDrainPerMinute
                : config.awayRefillPerMinute;
          const sign = context === 'away' ? 1 : -1;
          const room = context === 'away' ? 100 - signal : signal;
          // Choose minutes so the result stays inside 0..100 (no clamping) and the
          // elapsed time stays within the 365-day cap, where the step is linear.
          // Dividing by a tiny rate can overflow to Infinity, so cap it explicitly.
          const capMinutes = MAX_ELAPSED_MS / MS_PER_MINUTE;
          const minutes =
            rate > 0 ? Math.min((fraction * room) / rate, capMinutes) : fraction * 1000;
          const elapsedMs = minutes * MS_PER_MINUTE;

          const result = advanceSignal({ signal, context, elapsedMs, demoMode: false }, config);
          const expected = signal + sign * rate * (elapsedMs / MS_PER_MINUTE);
          expect(Math.abs(result - expected)).toBeLessThanOrEqual(TOLERANCE);

          const zero = advanceSignal(
            { signal, context, elapsedMs: 0, demoMode: false },
            config,
          );
          expect(zero).toBe(signal);
        },
      ),
      runs,
    );
  });

  // Feature: signal-engine, Property 7: Demo mode equals scaled time
  // Validates: Requirements 5.1, 5.2, 5.3, 5.4
  it('Property 7: demo mode equals scaled time', () => {
    fc.assert(
      fc.property(
        signalArb,
        contextArb,
        validConfigArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        (signal, context, config, fraction) => {
          const elapsedMs = fraction * (MAX_ELAPSED_MS / config.demoMultiplier) * 0.99;

          const demo = advanceSignal({ signal, context, elapsedMs, demoMode: true }, config);
          const scaled = advanceSignal(
            { signal, context, elapsedMs: elapsedMs * config.demoMultiplier, demoMode: false },
            config,
          );
          expect(demo).toBe(scaled);
        },
      ),
      runs,
    );
  });

  // Feature: signal-engine, Property 7: with demo mode off the elapsed time is used unchanged
  // Validates: Requirements 5.2
  it('Property 7: demo mode off uses the elapsed time unchanged', () => {
    fc.assert(
      fc.property(
        signalArb,
        contextArb,
        validConfigArb,
        elapsedMsArb,
        (signal, context, config, elapsedMs) => {
          const capped = Math.min(elapsedMs, MAX_ELAPSED_MS);
          const rate =
            context === 'passive'
              ? -config.passiveDrainPerMinute
              : context === 'intentional'
                ? -config.intentionalDrainPerMinute
                : config.awayRefillPerMinute;
          const expected = clamp(signal + rate * (capped / MS_PER_MINUTE));

          const result = advanceSignal({ signal, context, elapsedMs, demoMode: false }, config);
          expect(Math.abs(result - expected)).toBeLessThanOrEqual(TOLERANCE);
        },
      ),
      runs,
    );
  });
});

function effectiveElapsedMs(elapsedMs: number, demoMode: boolean, multiplier: number): number {
  const base = elapsedMs > 0 ? elapsedMs : 0;
  const scaled = demoMode ? base * multiplier : base;
  return Math.min(scaled, MAX_ELAPSED_MS);
}
