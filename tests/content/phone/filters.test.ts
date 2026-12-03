import { describe, expect, it } from 'vitest';
import {
  discreteTransfer,
  lcdTransferTables,
  pixelFilterUsable,
  pixelateGeometry,
} from '../../../src/content/phone/filters';
import type { Rgb } from '../../../src/content/shared/colour';
import { LCD_PALETTE } from '../../../src/content/shared/palette';

/** The 8-bit sRGB colour the LCD filter gives for a luminance, as Chrome would quantise it. */
function lcdColour(luminance: number): Rgb {
  const tables = lcdTransferTables();
  const code = (table: readonly number[]): number =>
    Math.round(discreteTransfer(table, luminance) * 255);
  return { r: code(tables.r), g: code(tables.g), b: code(tables.b) };
}

describe('lcdTransferTables', () => {
  it('has four steps per channel, each in 0..1', () => {
    const tables = lcdTransferTables();
    for (const table of [tables.r, tables.g, tables.b]) {
      expect(table).toHaveLength(4);
      for (const v of table) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });

  it('maps the four luminance steps to dark, mid, light and pale', () => {
    expect(lcdColour(0)).toEqual(LCD_PALETTE.dark);
    expect(lcdColour(0.3)).toEqual(LCD_PALETTE.mid);
    expect(lcdColour(0.6)).toEqual(LCD_PALETTE.light);
    expect(lcdColour(0.9)).toEqual(LCD_PALETTE.pale);
  });

  it('turns black text dark and page white pale', () => {
    expect(lcdColour(0)).toEqual(LCD_PALETTE.dark);
    expect(lcdColour(1)).toEqual(LCD_PALETTE.pale);
  });

  it('switches steps exactly at 0.25, 0.5 and 0.75', () => {
    expect(lcdColour(0.2499)).toEqual(LCD_PALETTE.dark);
    expect(lcdColour(0.25)).toEqual(LCD_PALETTE.mid);
    expect(lcdColour(0.4999)).toEqual(LCD_PALETTE.mid);
    expect(lcdColour(0.5)).toEqual(LCD_PALETTE.light);
    expect(lcdColour(0.7499)).toEqual(LCD_PALETTE.light);
    expect(lcdColour(0.75)).toEqual(LCD_PALETTE.pale);
  });
});

describe('pixelateGeometry', () => {
  it('is null when there is no pixelation', () => {
    expect(pixelateGeometry(0)).toBeNull();
    expect(pixelateGeometry(Number.NaN)).toBeNull();
  });

  it('gives blocks of exactly the requested size with no overlap', () => {
    for (let b = 2; b <= 12; b += 1) {
      const g = pixelateGeometry(b);
      expect(g).not.toBeNull();
      if (g === null) continue;
      expect(g.block).toBe(b);
      expect(g.sample).toBe(g.radius);
      expect(2 * g.radius + 1 + g.gap).toBe(b);
    }
  });
});

describe('pixelFilterUsable', () => {
  it('is false without a CSS global, whatever the override', () => {
    expect(pixelFilterUsable()).toBe(false);
    expect(pixelFilterUsable(true)).toBe(false);
    expect(pixelFilterUsable(false)).toBe(false);
  });
});
