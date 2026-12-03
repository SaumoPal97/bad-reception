import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  GLYPH_HEIGHT,
  GLYPHS,
  REPLACEMENT_GLYPH,
  textBitmap,
  type Glyph,
  type TextBitmap,
} from '../../../src/content/shared/bitmap-font';
import { MESSAGES } from '../../../src/content/shared/messages';
import { PROPERTY_RUNS, stringArb } from '../arbitraries';

/** Blank columns between glyphs when no spacing is given. */
const DEFAULT_SPACING = 1;

/** No spacing argument, or a whole spacing in the honoured range 0..8. */
const spacingArb: fc.Arbitrary<number | undefined> = fc.oneof(
  fc.constant(undefined),
  fc.integer({ min: 0, max: 8 }),
);

/** Any string, with Message text and strings built from glyph characters over-represented. */
const textArb: fc.Arbitrary<string> = fc.oneof(
  stringArb,
  fc.constantFrom(...MESSAGES),
  fc.string({ unit: fc.constantFrom(...GLYPHS.keys()) }),
);

/** The glyph the font should draw for one code point. */
function expectedGlyph(char: string): Glyph {
  return GLYPHS.get(char) ?? REPLACEMENT_GLYPH;
}

/** The columns `left .. left + width - 1` of a bitmap as `#` and `.` rows. */
function columnsOf(bitmap: TextBitmap, left: number, width: number): string[] {
  const rows: string[] = [];
  for (let row = 0; row < bitmap.height; row++) {
    let line = '';
    for (let column = left; column < left + width; column++) {
      line += bitmap.bits[row * bitmap.width + column] === 1 ? '#' : '.';
    }
    rows.push(line);
  }
  return rows;
}

describe('Property 18: the bitmap font covers every message and never fails', () => {
  // Feature: reception-effects, Property 18: The bitmap font covers every message and never fails
  // (every code point of every Message has a glyph)
  // Validates: Requirements 23.1, 23.2, 23.3, 23.4
  it('has a glyph for every code point of every Message', () => {
    expect(MESSAGES.length).toBeGreaterThan(0);
    for (const message of MESSAGES) {
      for (const char of message) {
        expect(GLYPHS.has(char), `no glyph for ${JSON.stringify(char)} in ${message}`).toBe(true);
      }
    }
    fc.assert(
      fc.property(fc.constantFrom(...MESSAGES), (message) => {
        for (const char of message) expect(GLYPHS.has(char)).toBe(true);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 18: The bitmap font covers every message and never fails
  // (every glyph is GLYPH_HEIGHT rows of equal length made only of # and .)
  // Validates: Requirements 23.1, 23.2, 23.3, 23.4
  it('has well-formed glyphs, each keyed by one code point', () => {
    const glyphs: readonly (readonly [string, Glyph])[] = [
      ...GLYPHS.entries(),
      ['replacement', REPLACEMENT_GLYPH],
    ];
    for (const [char, glyph] of glyphs) {
      if (char !== 'replacement') expect(Array.from(char)).toHaveLength(1);
      expect(glyph.rows).toHaveLength(GLYPH_HEIGHT);
      expect(glyph.width).toBeGreaterThanOrEqual(1);
      expect(glyph.width).toBeLessThanOrEqual(5);
      for (const row of glyph.rows) {
        expect(row).toHaveLength(glyph.width);
        expect(row).toMatch(/^[#.]+$/);
      }
    }
  });

  // Feature: reception-effects, Property 18: The bitmap font covers every message and never fails
  // (for any string, textBitmap never throws, has height GLYPH_HEIGHT and the summed width, draws
  // each code point's glyph or REPLACEMENT_GLYPH, leaves the gaps blank and is deterministic)
  // Validates: Requirements 23.1, 23.2, 23.3, 23.4
  it('renders any string by code point without throwing', () => {
    fc.assert(
      fc.property(textArb, spacingArb, (text, spacing) => {
        const bitmap = textBitmap(text, spacing);
        const gap = spacing ?? DEFAULT_SPACING;
        const glyphs = Array.from(text, expectedGlyph);

        const glyphWidths = glyphs.reduce((sum, glyph) => sum + glyph.width, 0);
        const expectedWidth = glyphWidths + (glyphs.length > 1 ? gap * (glyphs.length - 1) : 0);
        expect(bitmap.height).toBe(GLYPH_HEIGHT);
        expect(bitmap.width).toBe(expectedWidth);
        expect(bitmap.bits).toHaveLength(expectedWidth * GLYPH_HEIGHT);

        let left = 0;
        glyphs.forEach((glyph, index) => {
          expect(columnsOf(bitmap, left, glyph.width)).toEqual(glyph.rows);
          left += glyph.width;
          if (index < glyphs.length - 1) {
            const blank = Array.from({ length: GLYPH_HEIGHT }, () => '.'.repeat(gap));
            expect(columnsOf(bitmap, left, gap)).toEqual(blank);
            left += gap;
          }
        });
        expect(left).toBe(expectedWidth);

        expect(textBitmap(text, spacing)).toEqual(bitmap);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
