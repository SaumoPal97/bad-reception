import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  createConfig,
  validateConfig,
  type EngineConfig,
} from '../../src/engine/config';
import { PROPERTY_RUNS, anyConfigArb, validConfigArb } from './arbitraries';

/** Independent statement of the valid space, written without using validateConfig. */
function isInValidSpace(c: EngineConfig): boolean {
  const values = [
    c.passiveDrainPerMinute,
    c.intentionalDrainPerMinute,
    c.awayRefillPerMinute,
    c.focusBonus,
    c.focusSessionMinutes,
    c.demoMultiplier,
  ];
  return (
    values.every((v) => Number.isFinite(v)) &&
    c.passiveDrainPerMinute > c.intentionalDrainPerMinute &&
    c.intentionalDrainPerMinute >= 0 &&
    c.awayRefillPerMinute >= 0 &&
    c.focusBonus >= 0 &&
    c.focusBonus <= 100 &&
    c.focusSessionMinutes > 0 &&
    c.demoMultiplier >= 1 &&
    c.demoMultiplier <= 10000
  );
}

const DEFAULTS_SNAPSHOT = {
  passiveDrainPerMinute: 4.0,
  intentionalDrainPerMinute: 1.5,
  awayRefillPerMinute: 1.0,
  focusBonus: 40,
  focusSessionMinutes: 25,
  demoMultiplier: 60,
};

describe('configuration validation', () => {
  // Feature: signal-engine, Property 8: Configuration validation accepts exactly the valid space
  // Validates: Requirements 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8
  it('Property 8: validation accepts exactly the valid space', () => {
    fc.assert(
      fc.property(anyConfigArb, (candidate) => {
        const result = validateConfig(candidate);
        expect(result.ok).toBe(isInValidSpace(candidate));
        if (result.ok) {
          expect(result.config).toEqual(candidate);
        } else {
          expect(result.errors.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: signal-engine, Property 8 (generator check): validConfigArb only makes valid configs
  // Validates: Requirements 1.3, 2.2
  it('Property 8: every generated valid config is accepted, and createConfig keeps it', () => {
    fc.assert(
      fc.property(validConfigArb, (valid) => {
        expect(validateConfig(valid).ok).toBe(true);
        expect(createConfig(valid)).toEqual(valid);
        expect(DEFAULT_CONFIG).toEqual(DEFAULTS_SNAPSHOT);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
