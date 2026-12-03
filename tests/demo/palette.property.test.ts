import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isSaturatedRed, relativeLuminance, type Rgb } from '../../src/content/shared/colour';
import {
  FOCUS_PAIRS,
  PAGE_COLOURS,
  PAGE_PALETTE,
  TEXT_PAIRS,
  type PageColourName,
} from '../../src/demo/palette';
import { PROPERTY_RUNS } from './arbitraries';

/** The WCAG 2 contrast ratio of two colours: (lighter + 0.05) / (darker + 0.05). */
function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** The contrast ratio of a pair of Page_Palette names. */
function pairRatio([fg, bg]: readonly [PageColourName, PageColourName]): number {
  return contrastRatio(PAGE_PALETTE[fg], PAGE_PALETTE[bg]);
}

describe('Property 16: The Page_Palette is safe to look at and legible', () => {
  // Feature: try-it-page, Property 16: The Page_Palette is safe to look at and legible
  // **Validates: Requirements 18.3**
  it('no Page_Palette colour is Saturated_Red', () => {
    fc.assert(
      fc.property(fc.constantFrom(...PAGE_COLOURS), (colour) => {
        expect(isSaturatedRed(colour)).toBe(false);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 16: The Page_Palette is safe to look at and legible
  // **Validates: Requirements 16.7**
  it('every text pair has a contrast ratio of at least 4.5:1', () => {
    fc.assert(
      fc.property(fc.constantFrom(...TEXT_PAIRS), (pair) => {
        expect(pairRatio(pair)).toBeGreaterThanOrEqual(4.5);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 16: The Page_Palette is safe to look at and legible
  // **Validates: Requirements 16.2**
  it('every focus pair has a contrast ratio of at least 3:1', () => {
    fc.assert(
      fc.property(fc.constantFrom(...FOCUS_PAIRS), (pair) => {
        expect(pairRatio(pair)).toBeGreaterThanOrEqual(3);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 16: The Page_Palette is safe to look at and legible
  // **Validates: Requirements 16.2, 16.7**
  it('the tightest pairs match the ratios worked by hand', () => {
    // Worked by hand from the hex values: feed-ink-muted #435238 has L 0.0751 and
    // phone-screen #C9D6AE has L 0.6357, so 0.6857 / 0.1251 = 5.48; amber #F2B54A has
    // L 0.5242 and phone-bezel #3E4652 has L 0.0601, so 0.5742 / 0.1101 = 5.21.
    expect(pairRatio(['feed-ink-muted', 'phone-screen'])).toBeCloseTo(5.48, 1);
    expect(pairRatio(['amber', 'phone-bezel'])).toBeCloseTo(5.21, 1);
  });
});
