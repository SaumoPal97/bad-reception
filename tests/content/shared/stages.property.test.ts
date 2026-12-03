import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stageForSignal } from '../../../src/content/shared/stages';
import { PROPERTY_RUNS, anySignalArb, signalArb } from '../../engine/arbitraries';

/** The threshold table from the requirements, written out independently. */
function expectedStage(signal: number): number {
  if (signal >= 80) return 0;
  if (signal >= 60) return 1;
  if (signal >= 40) return 2;
  if (signal >= 20) return 3;
  if (signal > 0) return 4;
  return 5;
}

describe('stage mapping properties', () => {
  // Feature: signal-engine, Property 9: Stage mapping is total
  // Validates: Requirements 7.1, 7.2, 7.5
  it('Property 9: stage mapping is total', () => {
    fc.assert(
      fc.property(signalArb, anySignalArb, (signal, anySignal) => {
        const stage = stageForSignal(signal);
        expect(Number.isInteger(stage)).toBe(true);
        expect(stage).toBeGreaterThanOrEqual(0);
        expect(stage).toBeLessThanOrEqual(5);
        expect(stage).toBe(expectedStage(signal));

        const other = stageForSignal(anySignal);
        expect(Number.isInteger(other)).toBe(true);
        expect(other).toBeGreaterThanOrEqual(0);
        expect(other).toBeLessThanOrEqual(5);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: signal-engine, Property 10: Stage mapping is monotonic
  // Validates: Requirements 7.3
  it('Property 10: stage mapping is monotonic', () => {
    fc.assert(
      fc.property(signalArb, signalArb, (x, y) => {
        const low = Math.min(x, y);
        const high = Math.max(x, y);
        expect(stageForSignal(low)).toBeGreaterThanOrEqual(stageForSignal(high));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
