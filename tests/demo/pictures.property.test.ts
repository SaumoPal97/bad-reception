import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { relativeLuminance, type Rgb } from '../../src/content/shared/colour';
import { avatarShapes } from '../../src/demo/avatar';
import type { PhotoKind } from '../../src/demo/feed-data';
import { PAGE_PALETTE } from '../../src/demo/palette';
import { photoShapes } from '../../src/demo/photo';
import type { Shape } from '../../src/demo/shapes';
import { PROPERTY_RUNS, handleArb } from './arbitraries';

/** Slack for floating point sums such as `0.5 + (x − 0.5) × scale` landing on an edge. */
const EPS = 1e-9;

const PHOTO_KINDS: readonly PhotoKind[] = ['moon-over-roofs', 'loaf', 'kite', 'cat-on-sill'];

/** The WCAG 2 contrast ratio of two colours: (lighter + 0.05) / (darker + 0.05). */
function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Whether a number is finite and within 0..1 (with EPS slack). */
function inUnit(value: number): boolean {
  return Number.isFinite(value) && value >= -EPS && value <= 1 + EPS;
}

/** Whether a shape lies wholly inside the unit box. */
function insideUnitBox(shape: Shape): boolean {
  switch (shape.kind) {
    case 'rect':
      return (
        shape.w >= 0 &&
        shape.h >= 0 &&
        inUnit(shape.x) &&
        inUnit(shape.y) &&
        inUnit(shape.x + shape.w) &&
        inUnit(shape.y + shape.h)
      );
    case 'ellipse':
      return (
        shape.rx >= 0 &&
        shape.ry >= 0 &&
        inUnit(shape.cx - shape.rx) &&
        inUnit(shape.cx + shape.rx) &&
        inUnit(shape.cy - shape.ry) &&
        inUnit(shape.cy + shape.ry)
      );
    case 'polygon':
      return shape.points.length > 0 && shape.points.every(([x, y]) => inUnit(x) && inUnit(y));
    case 'text':
      // The lettering's extent depends on the Bitmap_Font; its anchor at least must be inside.
      return shape.scale > 0 && inUnit(shape.x) && inUnit(shape.y);
  }
}

/** Whether a colour name is a Page_Palette name (own key, not an inherited one). */
function isPageColour(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(PAGE_PALETTE, name);
}

/** A copy of a string built from its UTF-16 code units, lone surrogates kept. */
function copyOf(text: string): string {
  return text.split('').join('');
}

describe('Property 15: Avatars and photos are deterministic, in bounds and in palette', () => {
  // Feature: try-it-page, Property 15: Avatars and photos are deterministic, in bounds and in palette
  // **Validates: Requirements 11.3, 18.3**
  it('an Avatar is deterministic, inside the unit box, in Avatar colours and legible', () => {
    fc.assert(
      fc.property(handleArb, (handle) => {
        const shapes = avatarShapes(handle);
        expect(avatarShapes(handle)).toEqual(shapes);
        const copy = copyOf(handle);
        expect(copy).toBe(handle);
        expect(avatarShapes(copy)).toEqual(shapes);

        const [tile, ...figure] = shapes;
        expect(tile).toEqual({
          kind: 'rect',
          x: 0,
          y: 0,
          w: 1,
          h: 1,
          colour: tile?.colour,
          alpha: 1,
        });
        expect(figure.length).toBeGreaterThan(0);
        if (tile === undefined) return;

        for (const shape of shapes) {
          expect(insideUnitBox(shape)).toBe(true);
          expect(shape.colour.startsWith('avatar-')).toBe(true);
          expect(isPageColour(shape.colour)).toBe(true);
          expect(shape.alpha).toBeGreaterThanOrEqual(0);
          expect(shape.alpha).toBeLessThanOrEqual(1);
        }

        const background = PAGE_PALETTE[tile.colour];
        for (const shape of figure) {
          expect(shape.colour).not.toBe(tile.colour);
          expect(contrastRatio(PAGE_PALETTE[shape.colour], background)).toBeGreaterThanOrEqual(3);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 15: Avatars and photos are deterministic, in bounds and in palette
  // **Validates: Requirements 11.4, 18.3**
  it('a Feed_Photo is deterministic, inside the unit box and in Page_Palette colours', () => {
    fc.assert(
      fc.property(fc.constantFrom(...PHOTO_KINDS), (kind) => {
        const shapes = photoShapes(kind);
        expect(photoShapes(kind)).toEqual(shapes);
        expect(shapes.length).toBeGreaterThan(0);
        expect(shapes[0]).toEqual({
          kind: 'rect',
          x: 0,
          y: 0,
          w: 1,
          h: 1,
          colour: shapes[0]?.colour,
          alpha: 1,
        });

        for (const shape of shapes) {
          expect(insideUnitBox(shape)).toBe(true);
          expect(isPageColour(shape.colour)).toBe(true);
          expect(shape.alpha).toBeGreaterThanOrEqual(0);
          expect(shape.alpha).toBeLessThanOrEqual(1);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
