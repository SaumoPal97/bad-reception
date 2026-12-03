import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { sanitiseContext, sanitiseElapsedMs, sanitiseSignal } from '../../src/engine/sanitise';
import { PROPERTY_RUNS, anyElapsedMsArb, anySignalArb } from './arbitraries';

const CONTEXTS: readonly string[] = ['passive', 'intentional', 'away'];

describe('sanitisers', () => {
  // Feature: signal-engine, Property 15: Sanitisers are total and idempotent
  // Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.6
  it('Property 15: sanitisers are total and idempotent', () => {
    fc.assert(
      fc.property(anySignalArb, anyElapsedMsArb, fc.string(), (signal, elapsed, context) => {
        const s = sanitiseSignal(signal);
        expect(Number.isFinite(s)).toBe(true);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(100);
        expect(sanitiseSignal(s)).toBe(s);

        const e = sanitiseElapsedMs(elapsed);
        expect(Number.isNaN(e)).toBe(false);
        expect(e).toBeGreaterThanOrEqual(0);

        expect(CONTEXTS).toContain(sanitiseContext(context));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
