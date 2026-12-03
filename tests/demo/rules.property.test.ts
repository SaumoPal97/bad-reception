import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decayNote, decimalText, ruleTexts } from '../../src/demo/rules';
import { PROPERTY_RUNS, validConfigArb } from './arbitraries';

/** Plain base-10 digits, no exponent, no trailing zeros. */
const PLAIN_DECIMAL = /^-?\d+(\.\d*[1-9])?$/;

/**
 * Any finite double, plus the edges of String's exponent form: -0, the thresholds
 * 1e-7 and 1e21 either side, subnormals, the smallest and largest doubles, and
 * negatives of them.
 */
const finiteDoubleArb: fc.Arbitrary<number> = fc.oneof(
  {
    weight: 3,
    arbitrary: fc.double({ min: -Number.MAX_VALUE, max: Number.MAX_VALUE, noNaN: true }),
  },
  {
    weight: 2,
    arbitrary: fc
      .constantFrom(
        0,
        -0,
        1,
        1.5,
        0.1,
        0.000001,
        1e-7,
        1.5e-7,
        1.5e-300,
        5e-324,
        Number.MIN_VALUE,
        2.2250738585072014e-308,
        5e20,
        1e21 - 131072,
        1e21,
        1.2345e21,
        1.7976931348623157e308,
        Number.MAX_SAFE_INTEGER,
        123456.789,
      )
      .chain((n) => fc.constantFrom(n, -n)),
  },
  {
    weight: 1,
    arbitrary: fc
      // Up to 9e307, so the result stays finite (2e308 would overflow to Infinity).
      .tuple(fc.integer({ min: 1, max: 9 }), fc.integer({ min: -323, max: 307 }))
      .map(([digit, exponent]) => Number(`${digit}e${exponent}`)),
  },
);

describe('Property 10: The rule texts carry the configured numbers', () => {
  // Feature: try-it-page, Property 10: The rule texts carry the configured numbers
  // **Validates: Requirements 4.2, 4.3, 4.6**
  it('each rule and the decay note contain their configured numbers, in order', () => {
    fc.assert(
      fc.property(validConfigArb, (config) => {
        const rules = ruleTexts(config);
        expect(rules).toHaveLength(4);
        // A count of points reads "N point" or "N points", so "N point" is always present.
        expect(rules[0]).toContain(`${decimalText(config.passiveDrainPerMinute)} point`);
        expect(rules[1]).toContain(`${decimalText(config.intentionalDrainPerMinute)} point`);
        expect(rules[2]).toContain(`${decimalText(config.awayRefillPerMinute)} point`);
        expect(rules[3]).toContain(`${decimalText(config.focusSessionMinutes)}-minute`);
        expect(rules[3]).toContain(`${decimalText(config.focusBonus)} point`);
        // The order is passive, intentional, away, focus.
        expect(rules[0]).toMatch(/^Scrolling a feed/);
        expect(rules[1]).toMatch(/^Watching a YouTube video/);
        expect(rules[2]).toMatch(/^While no tracked site/);
        expect(rules[3]).toMatch(/^Completing a /);
        expect(decayNote(config)).toContain(`runs ${decimalText(config.demoMultiplier)} times`);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 10: The rule texts carry the configured numbers
  // **Validates: Requirements 4.6**
  it('decimalText writes any finite number in plain digits that read back as it', () => {
    fc.assert(
      fc.property(finiteDoubleArb, (n) => {
        const text = decimalText(n);
        expect(text).toMatch(PLAIN_DECIMAL);
        expect(Number(text) === n).toBe(true);
        if (Object.is(n, -0)) {
          expect(text).toBe('0');
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
