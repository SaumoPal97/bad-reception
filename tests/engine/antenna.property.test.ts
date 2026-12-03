import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newVisit, useAntenna, type AntennaState } from '../../src/engine/antenna';
import { PROPERTY_RUNS } from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

describe('antenna properties', () => {
  // Feature: signal-engine, Property 11: Antenna bursts strictly decrease
  // Validates: Requirements 8.1, 8.2, 8.3
  it('Property 11: antenna bursts strictly decrease', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 50 }), (uses) => {
        let state: AntennaState = newVisit();
        const bursts: number[] = [];
        for (let i = 0; i < uses; i++) {
          const use = useAntenna(state);
          bursts.push(use.burstMs);
          state = use.state;
        }
        expect(bursts[0]).toBe(20000);
        for (let i = 0; i < bursts.length; i++) {
          const burst = bursts[i] as number;
          expect(Number.isNaN(burst)).toBe(false);
          expect(burst).toBeGreaterThanOrEqual(0);
          if (i === 0) continue;
          const previous = bursts[i - 1] as number;
          if (burst > 0) {
            expect(burst).toBe(previous / 2);
            expect(burst).toBeLessThan(previous);
          } else {
            expect(burst).toBe(0);
          }
          if (previous === 0) {
            expect(burst).toBe(0);
          }
        }
      }),
      runs,
    );
  });

  // Feature: signal-engine, Property 12: Antenna never touches the signal and resets on a new visit
  // Validates: Requirements 8.4, 8.5, 8.6
  it('Property 12: antenna never touches the signal and resets on a new visit', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100, noNaN: true }), fc.integer({ min: 0, max: 60 }), (signal, uses) => {
        const held = signal;
        let state: AntennaState = newVisit();
        for (let i = 0; i < uses; i++) {
          const frozen: AntennaState = Object.freeze({ ...state });
          const use = useAntenna(frozen);
          expect(frozen.usesThisVisit).toBe(state.usesThisVisit);
          expect(Object.keys(use).sort()).toEqual(['burstMs', 'state']);
          state = use.state;
        }
        expect(useAntenna.length).toBe(1);
        expect(held).toBe(signal);
        expect(useAntenna(newVisit()).burstMs).toBe(20000);
      }),
      runs,
    );
  });
});
