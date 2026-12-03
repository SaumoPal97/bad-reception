import { describe, expect, it } from 'vitest';
import {
  GLYPH_HEIGHT,
  GLYPHS,
  REPLACEMENT_GLYPH,
  textBitmap,
  type Glyph,
  type TextBitmap,
} from '../../../src/content/shared/bitmap-font';
import { MESSAGES, NO_SERVICE } from '../../../src/content/shared/messages';

/** The glyph for one character, failing the test if the font has none. */
function glyphFor(char: string): Glyph {
  const glyph = GLYPHS.get(char);
  if (glyph === undefined) throw new Error(`no glyph for ${JSON.stringify(char)}`);
  return glyph;
}

/** The rows of a bitmap as `#` and `.` strings, for comparing with glyph rows. */
function rowsOf(bitmap: TextBitmap): string[] {
  const rows: string[] = [];
  for (let row = 0; row < bitmap.height; row++) {
    let line = '';
    for (let column = 0; column < bitmap.width; column++) {
      line += bitmap.bits[row * bitmap.width + column] === 1 ? '#' : '.';
    }
    rows.push(line);
  }
  return rows;
}

describe('GLYPHS', () => {
  it('covers printable ASCII from space to ~ and the ellipsis', () => {
    for (let code = 0x20; code <= 0x7e; code++) {
      expect(GLYPHS.has(String.fromCharCode(code))).toBe(true);
    }
    expect(GLYPHS.has('…')).toBe(true);
  });

  it('gives every glyph GLYPH_HEIGHT rows of equal length made of # and .', () => {
    for (const [char, glyph] of [...GLYPHS, ['replacement', REPLACEMENT_GLYPH] as const]) {
      expect(glyph.rows, char).toHaveLength(GLYPH_HEIGHT);
      expect(glyph.width, char).toBeGreaterThanOrEqual(1);
      expect(glyph.width, char).toBeLessThanOrEqual(5);
      for (const row of glyph.rows) {
        expect(row, char).toHaveLength(glyph.width);
        expect(row, char).toMatch(/^[#.]+$/);
      }
    }
  });

  it('has a glyph for every character of every Message', () => {
    for (const message of MESSAGES) {
      for (const char of message) expect(GLYPHS.has(char), char).toBe(true);
    }
  });
});

describe('textBitmap', () => {
  it('gives width 0 and no bits for the empty string', () => {
    const bitmap = textBitmap('');
    expect(bitmap.width).toBe(0);
    expect(bitmap.height).toBe(GLYPH_HEIGHT);
    expect(bitmap.bits).toHaveLength(0);
  });

  it('lays out the No Service message with one blank column between glyphs', () => {
    const chars = [...NO_SERVICE];
    const expected =
      chars.reduce((sum, char) => sum + glyphFor(char).width, 0) + (chars.length - 1);
    const bitmap = textBitmap(NO_SERVICE);
    expect(bitmap.height).toBe(9);
    expect(bitmap.width).toBe(expected);
    expect(bitmap.bits).toHaveLength(expected * 9);
  });

  it('copies glyph pixels and leaves the spacing column blank', () => {
    const a = glyphFor('A');
    const b = glyphFor('B');
    const rows = rowsOf(textBitmap('AB'));
    rows.forEach((row, index) => {
      expect(row).toBe(`${a.rows[index] ?? ''}.${b.rows[index] ?? ''}`);
    });
  });

  it('uses the replacement glyph for an emoji, read as one code point', () => {
    const bitmap = textBitmap('👻');
    expect(bitmap.width).toBe(REPLACEMENT_GLYPH.width);
    expect(rowsOf(bitmap)).toEqual([...REPLACEMENT_GLYPH.rows]);
  });

  it('does not throw for an unpaired surrogate or a control character', () => {
    expect(() => textBitmap('a\uD800b\u0007')).not.toThrow();
    const bitmap = textBitmap('\uD800');
    expect(rowsOf(bitmap)).toEqual([...REPLACEMENT_GLYPH.rows]);
  });

  it('honours a custom spacing and falls back to 1 for a non-finite one', () => {
    const width = glyphFor('A').width + glyphFor('B').width;
    expect(textBitmap('AB', 0).width).toBe(width);
    expect(textBitmap('AB', 3).width).toBe(width + 3);
    expect(textBitmap('AB', NaN).width).toBe(width + 1);
    expect(textBitmap('AB', -2).width).toBe(width);
  });
});
