import { describe, expect, it } from 'vitest';
import { textBitmap } from '../../src/content/shared/bitmap-font';
import { textRects } from '../../src/demo/painter';
import type { Shape } from '../../src/demo/shapes';

type TextShape = Extract<Shape, { kind: 'text' }>;

function textShape(text: string, x: number, y: number, scale: number): TextShape {
  return { kind: 'text', x, y, scale, text, colour: 'caption-text', alpha: 1 };
}

/** The lit cells covered by the boxes, as "column,row" keys in font cells. */
function coveredCells(
  rects: ReturnType<typeof textRects>,
  left: number,
  top: number,
  cell: number,
): Set<string> {
  const cells = new Set<string>();
  for (const rect of rects) {
    for (let x = rect.x; x < rect.x + rect.w; x += cell) {
      for (let y = rect.y; y < rect.y + rect.h; y += cell) {
        cells.add(`${(x - left) / cell},${(y - top) / cell}`);
      }
    }
  }
  return cells;
}

describe('textRects (Requirement 10.5, 21.5)', () => {
  it('covers exactly the lit pixels of the bitmap with whole-number boxes', () => {
    const shape = textShape('CH 13', 10, 20, 3);
    const rects = textRects(shape, 1, 1);
    for (const rect of rects) {
      for (const value of [rect.x, rect.y, rect.w, rect.h]) {
        expect(Number.isInteger(value)).toBe(true);
      }
      expect(rect.h).toBe(3);
      expect(rect.w % 3).toBe(0);
    }

    const bitmap = textBitmap('CH 13');
    const lit = new Set<string>();
    for (let row = 0; row < bitmap.height; row += 1) {
      for (let column = 0; column < bitmap.width; column += 1) {
        if (bitmap.bits[row * bitmap.width + column] === 1) lit.add(`${column},${row}`);
      }
    }
    expect(coveredCells(rects, 10, 20, 3)).toEqual(lit);
  });

  it('rounds fractional positions and scales to whole pixels', () => {
    const rects = textRects(textShape('I', 0.4, 0.6, 1), 2.6, 2.6);
    expect(rects.length).toBeGreaterThan(0);
    // Cell size round(1 × 2.6) = 3; origin round(0.4 × 2.6) = 1, round(0.6 × 2.6) = 2.
    expect(rects[0]).toEqual({ x: 1, y: 2, w: 9, h: 3 });
  });

  it('gives no boxes for bad scales or positions', () => {
    expect(textRects(textShape('A', 0, 0, 0), 1, 1)).toEqual([]);
    expect(textRects(textShape('A', Number.NaN, 0, 1), 1, 1)).toEqual([]);
    expect(textRects(textShape('A', 0, 0, 1), Number.POSITIVE_INFINITY, 1)).toEqual([]);
    expect(textRects(textShape('', 0, 0, 1), 1, 1)).toEqual([]);
  });
});
