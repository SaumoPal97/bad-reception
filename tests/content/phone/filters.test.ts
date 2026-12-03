import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LCD_FILTER_ID,
  PIXELATE_FILTER_ID,
  PIXEL_FILTER_ENABLED,
  discreteTransfer,
  lcdTransferTables,
  pixelFilterDecision,
  pixelFilterUsable,
  pixelateGeometry,
  type FilterLookupRoot,
  type PixelFilterFacts,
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

describe('PIXEL_FILTER_ENABLED', () => {
  it('is on in production, behind the run-time check', () => {
    expect(PIXEL_FILTER_ENABLED).toBe(true);
  });
});

describe('pixelFilterDecision', () => {
  const allTrue: PixelFilterFacts = {
    enabled: true,
    supportsBlur: true,
    supportsUrl: true,
    filtersResolve: true,
  };

  it('is on when every fact holds', () => {
    expect(pixelFilterDecision(allTrue)).toBe(true);
  });

  it('is off when any one fact is false', () => {
    for (const key of ['enabled', 'supportsBlur', 'supportsUrl', 'filtersResolve'] as const) {
      expect(pixelFilterDecision({ ...allTrue, [key]: false })).toBe(false);
    }
  });

  it('is off with the override false, even when every fact holds', () => {
    expect(pixelFilterDecision({ ...allTrue, override: false })).toBe(false);
  });

  it('is on with the override true and enabled false when every support fact holds', () => {
    expect(pixelFilterDecision({ ...allTrue, enabled: false, override: true })).toBe(true);
  });

  it('is off with the override true when a support fact is false', () => {
    expect(pixelFilterDecision({ ...allTrue, override: true, supportsUrl: false })).toBe(false);
  });
});

/** A fake shadow root whose ids map to the given elements. */
function fakeRoot(
  elements: Readonly<Record<string, { namespaceURI: string | null; localName: string }>>,
): FilterLookupRoot {
  return { getElementById: (id) => elements[id] ?? null };
}

const SVG_FILTER = { namespaceURI: 'http://www.w3.org/2000/svg', localName: 'filter' };
const BOTH_FILTERS = fakeRoot({ [PIXELATE_FILTER_ID]: SVG_FILTER, [LCD_FILTER_ID]: SVG_FILTER });

describe('pixelFilterUsable', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is false without a CSS global, whatever the override', () => {
    expect(typeof globalThis.CSS).toBe('undefined');
    expect(pixelFilterUsable(BOTH_FILTERS)).toBe(false);
    expect(pixelFilterUsable(BOTH_FILTERS, true)).toBe(false);
    expect(pixelFilterUsable(BOTH_FILTERS, false)).toBe(false);
  });

  it('is false when CSS.supports throws', () => {
    vi.stubGlobal('CSS', {
      supports: () => {
        throw new Error('no');
      },
    });
    expect(pixelFilterUsable(BOTH_FILTERS)).toBe(false);
  });

  it('is true when CSS.supports passes and both ids resolve to SVG filters', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    expect(pixelFilterUsable(BOTH_FILTERS)).toBe(true);
    expect(pixelFilterUsable(BOTH_FILTERS, true)).toBe(true);
    expect(pixelFilterUsable(BOTH_FILTERS, false)).toBe(false);
  });

  it('is false when an id is missing or resolves to a non-SVG element', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    expect(pixelFilterUsable(fakeRoot({ [PIXELATE_FILTER_ID]: SVG_FILTER }))).toBe(false);
    const htmlDiv = { namespaceURI: 'http://www.w3.org/1999/xhtml', localName: 'div' };
    expect(
      pixelFilterUsable(fakeRoot({ [PIXELATE_FILTER_ID]: SVG_FILTER, [LCD_FILTER_ID]: htmlDiv })),
    ).toBe(false);
    const svgRect = { namespaceURI: SVG_FILTER.namespaceURI, localName: 'rect' };
    expect(
      pixelFilterUsable(fakeRoot({ [PIXELATE_FILTER_ID]: svgRect, [LCD_FILTER_ID]: SVG_FILTER })),
    ).toBe(false);
  });

  it('is false when the id lookup throws', () => {
    vi.stubGlobal('CSS', { supports: () => true });
    const throwing: FilterLookupRoot = {
      getElementById: () => {
        throw new Error('no');
      },
    };
    expect(pixelFilterUsable(throwing)).toBe(false);
  });
});
