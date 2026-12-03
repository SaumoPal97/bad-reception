import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isSaturatedRed, relativeLuminance, type Rgb } from '../../src/content/shared/colour';
import { POPUP_COLOURS, POPUP_PALETTE, POPUP_TEXT_PAIRS } from '../../src/popup/palette';
import { PROPERTY_RUNS } from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

/** WCAG 2 AA minimum contrast for normal text. */
const MIN_TEXT_CONTRAST = 4.5;

/**
 * The WCAG 2 contrast ratio worked straight from `relativeLuminance`, independent of the
 * module's own `contrastRatio`, so the property checks the palette and not the helper.
 */
function wcagContrast(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe('the Popup_Palette', () => {
  // Feature: popup, Property 12: No popup colour is saturated red and every text pair is legible
  // Validates: Requirements 14.4, 14.5
  it('Property 12: no popup colour is saturated red and every text pair is legible', () => {
    expect(POPUP_COLOURS.length).toBeGreaterThan(0);
    expect(POPUP_TEXT_PAIRS.length).toBeGreaterThan(0);

    fc.assert(
      fc.property(fc.constantFrom(...POPUP_COLOURS), (colour) => {
        expect(isSaturatedRed(colour), JSON.stringify(colour)).toBe(false);
      }),
      runs,
    );

    fc.assert(
      fc.property(fc.constantFrom(...POPUP_TEXT_PAIRS), (pair) => {
        const foreground: Rgb | undefined = POPUP_PALETTE[pair.foreground];
        const background: Rgb | undefined = POPUP_PALETTE[pair.background];
        expect(foreground, pair.foreground).toBeDefined();
        expect(background, pair.background).toBeDefined();
        if (foreground === undefined || background === undefined) return;
        const ratio = wcagContrast(foreground, background);
        expect(
          ratio,
          `${pair.foreground} on ${pair.background} (${pair.use}): ${ratio.toFixed(2)}:1`,
        ).toBeGreaterThanOrEqual(MIN_TEXT_CONTRAST);
      }),
      runs,
    );
  });
});
