import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { shouldAskForPhoneWindow } from '../../../src/content/shared/phone-window';
import type { Mode } from '../../../src/intent';
import { PROPERTY_RUNS } from '../arbitraries';

/** Widths around the 600 px limit, everyday windows, and broken values. */
const widthArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 320, 430, 599, 599.5, 600, 600.0001, 601, 1512, -0, -1),
  fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
  fc.integer({ min: 0, max: 4000 }),
  fc.double({ noNaN: false }),
);

describe('Feature: device-frame, Property 9: The page asks for a phone window exactly when it should', () => {
  it('is true exactly for a phone-mode top frame wider than 600 px with the setting on', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<Mode>('tv', 'phone'),
        widthArb,
        fc.boolean(),
        fc.boolean(),
        (mode, innerWidth, topFrame, phoneWindow) => {
          const expected = mode === 'phone' && topFrame && innerWidth > 600 && phoneWindow;
          expect(shouldAskForPhoneWindow({ mode, innerWidth, topFrame, phoneWindow })).toBe(
            expected,
          );
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
