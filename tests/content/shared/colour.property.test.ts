import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  isSaturatedRed,
  RED_HUE_FROM,
  RED_HUE_TO,
  SATURATED_RED_MIN_S,
  toHsl,
  type Rgb,
} from '../../../src/content/shared/colour';
import { MESSAGES } from '../../../src/content/shared/messages';
import { ALL_COLOURS, GREY_WEDGE, TEST_CARD_PALETTE } from '../../../src/content/shared/palette';
import { signOffSlateLayout } from '../../../src/content/tv/sign-off';
import { testCardLayout, type CardLayout } from '../../../src/content/tv/test-card';
import { PROPERTY_RUNS } from '../arbitraries';

/** Any whole sRGB code, with the ends over-represented. */
const channelArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 255 }),
  fc.constantFrom(0, 1, 127, 128, 254, 255),
);

/** Any sRGB colour with whole channels. */
const rgbArb: fc.Arbitrary<Rgb> = fc.record({ r: channelArb, g: channelArb, b: channelArb });

/** A card width: below the minimum, around it, and common Screen widths up to 1920. */
const widthArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 1, max: 1920 }),
  fc.integer({ min: 30, max: 70 }),
  fc.constantFrom(1, 39, 40, 47, 48, 320, 640, 854, 1280, 1920),
);

/** A card height: below the minimum, around it, and common Screen heights up to 1080. */
const heightArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 1, max: 1080 }),
  fc.integer({ min: 20, max: 60 }),
  fc.constantFrom(1, 35, 36, 39, 40, 180, 360, 480, 720, 1080),
);

/** Whether two colours have the same three channels. */
function sameRgb(a: Rgb, b: Rgb): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b;
}

/** Whether a colour is one of `ALL_COLOURS`, compared by channel values. */
function isOurColour(c: Rgb): boolean {
  return ALL_COLOURS.some((p) => sameRgb(p, c));
}

/** Checks every shape of a layout: its colour is ours and not red, and its text is a Message. */
function expectSafeLayout(layout: CardLayout): void {
  expect(layout.shapes.length).toBeGreaterThan(0);
  for (const shape of layout.shapes) {
    expect(isOurColour(shape.colour)).toBe(true);
    expect(isSaturatedRed(shape.colour)).toBe(false);
    if (shape.kind === 'text') expect(MESSAGES).toContain(shape.text);
  }
}

/**
 * HSL hue and saturation computed independently of `toHsl`, for whole-code channels:
 * hue from atan2 of the colour's opponent axes, saturation from max and min.
 */
function referenceHueSat(c: Rgb): { h: number; s: number } {
  const r = c.r / 255;
  const g = c.g / 255;
  const b = c.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return { h: 0, s: 0 };
  const l = (max + min) / 2;
  const s = d / (1 - Math.abs(2 * l - 1));
  // The hexagonal hue: the side of the hexagon by the largest channel, then the offset.
  let h: number;
  if (r === max) h = (g - b) / d;
  else if (g === max) h = 2 + (b - r) / d;
  else h = 4 + (r - g) / d;
  h *= 60;
  if (h < 0) h += 360;
  return { h: h % 360, s: Math.min(1, s) };
}

/** The distance between two hues in degrees, going round the circle the short way. */
function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return Math.min(d, 360 - d);
}

describe('Property 19: No colour we define is saturated red', () => {
  // Feature: reception-effects, Property 19: No colour we define is saturated red
  // (every colour in ALL_COLOURS)
  // Validates: Requirements 7.5, 17.5, 24.1
  it('no colour in ALL_COLOURS is Saturated_Red', () => {
    expect(ALL_COLOURS.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(fc.integer({ min: 0, max: ALL_COLOURS.length - 1 }), (i) => {
        const c = ALL_COLOURS[i];
        expect(c).toBeDefined();
        if (c !== undefined) expect(isSaturatedRed(c)).toBe(false);
      }),
      { numRuns: PROPERTY_RUNS },
    );
    // Every entry, not only the sampled ones.
    for (const c of ALL_COLOURS) expect(isSaturatedRed(c)).toBe(false);
  });

  // Feature: reception-effects, Property 19: No colour we define is saturated red
  // (every Test_Card colour has saturation of at most 0.5)
  // Validates: Requirements 7.5, 17.5, 24.1
  it('every Test_Card palette and grey wedge colour has HSL saturation at most 0.5', () => {
    for (const c of [...Object.values(TEST_CARD_PALETTE), ...GREY_WEDGE]) {
      expect(toHsl(c).s).toBeLessThanOrEqual(0.5);
    }
  });

  // Feature: reception-effects, Property 19: No colour we define is saturated red
  // (every shape of testCardLayout(w, h), and every text run is a Message)
  // Validates: Requirements 7.5, 17.5, 24.1
  it('every testCardLayout shape colour is ours and not Saturated_Red', () => {
    fc.assert(
      fc.property(widthArb, heightArb, (w, h) => {
        expectSafeLayout(testCardLayout(w, h));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 19: No colour we define is saturated red
  // (every shape of signOffSlateLayout(w, h), and every text run is a Message)
  // Validates: Requirements 7.5, 17.5, 24.1
  it('every signOffSlateLayout shape colour is ours and not Saturated_Red', () => {
    fc.assert(
      fc.property(widthArb, heightArb, (w, h) => {
        expectSafeLayout(signOffSlateLayout(w, h));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 19: No colour we define is saturated red
  // (isSaturatedRed is true exactly when the hue is 330° to 30° and saturation is above 0.6)
  // Validates: Requirements 7.5, 17.5, 24.1
  it('isSaturatedRed matches the hue and saturation rule over toHsl', () => {
    fc.assert(
      fc.property(rgbArb, (c) => {
        const hsl = toHsl(c);
        expect(hsl.h).toBeGreaterThanOrEqual(0);
        expect(hsl.h).toBeLessThan(360);
        expect(hsl.s).toBeGreaterThanOrEqual(0);
        expect(hsl.s).toBeLessThanOrEqual(1);

        const ref = referenceHueSat(c);
        expect(Math.abs(hsl.s - ref.s)).toBeLessThan(1e-9);
        if (ref.s > 0) expect(hueDistance(hsl.h, ref.h)).toBeLessThan(1e-9);

        const expected =
          hsl.s > SATURATED_RED_MIN_S && (hsl.h >= RED_HUE_FROM || hsl.h <= RED_HUE_TO);
        expect(isSaturatedRed(c)).toBe(expected);
        if (c.r === c.g && c.g === c.b) expect(isSaturatedRed(c)).toBe(false);
      }),
      { numRuns: PROPERTY_RUNS },
    );
    // Anchors: pure red and a deep crimson are Saturated_Red; the brick tone is not.
    expect(isSaturatedRed({ r: 255, g: 0, b: 0 })).toBe(true);
    expect(isSaturatedRed({ r: 200, g: 0, b: 60 })).toBe(true);
    expect(isSaturatedRed(TEST_CARD_PALETTE.brick)).toBe(false);
  });
});
