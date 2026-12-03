/**
 * The shape painter: renders a list of shapes from the Scene_Model, the Avatar generator
 * or the Feed_Photo generator on a Canvas 2D context. Every geometry and colour decision
 * is made by those pure modules; the painter only renders what they return.
 *
 * DOM module: it draws on a context it is given and reads no clock, storage or page state.
 */

import { textBitmap } from '../content/shared/bitmap-font';
import { cssColour } from '../content/shared/colour';
import { PAGE_PALETTE } from './palette';
import type { Shape } from './shapes';

/** One filled box in canvas pixels. */
export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

function finite(...values: readonly number[]): boolean {
  return values.every((value) => typeof value === 'number' && Number.isFinite(value));
}

/**
 * The canvas-pixel boxes that draw one Bitmap_Font text shape.
 *
 * Invariants: pure, total and deterministic. Each font pixel is
 * `max(1, round(scale × scaleX))` wide and `max(1, round(scale × scaleY))` high, so it is a
 * square whenever `scaleX` equals `scaleY`; font cell (column, row) of
 * `textBitmap(text)` starts at `round(x × scaleX) + column × width`,
 * `round(y × scaleY) + row × height`. Every returned value is a whole number and every
 * width and height is positive. Each run of lit pixels next to each other in one row is
 * one box, so the boxes cover exactly the lit pixels and never overlap. Any non-finite
 * input or a scale of 0 or less gives no boxes.
 */
export function textRects(
  shape: Extract<Shape, { kind: 'text' }>,
  scaleX: number,
  scaleY: number,
): PixelRect[] {
  if (!finite(shape.x, shape.y, shape.scale, scaleX, scaleY)) return [];
  if (shape.scale <= 0 || scaleX <= 0 || scaleY <= 0) return [];

  const cellW = Math.max(1, Math.round(shape.scale * scaleX));
  const cellH = Math.max(1, Math.round(shape.scale * scaleY));
  const left = Math.round(shape.x * scaleX);
  const top = Math.round(shape.y * scaleY);
  const bitmap = textBitmap(shape.text);

  const rects: PixelRect[] = [];
  for (let row = 0; row < bitmap.height; row += 1) {
    let column = 0;
    while (column < bitmap.width) {
      if (bitmap.bits[row * bitmap.width + column] !== 1) {
        column += 1;
        continue;
      }
      const start = column;
      while (column < bitmap.width && bitmap.bits[row * bitmap.width + column] === 1) {
        column += 1;
      }
      rects.push({
        x: left + start * cellW,
        y: top + row * cellH,
        w: (column - start) * cellW,
        h: cellH,
      });
    }
  }
  return rects;
}

/**
 * Paints shapes on a 2D context, back to front in list order. `scaleX` and `scaleY` map
 * the shapes' units to canvas pixels.
 *
 * Invariants:
 * - sets `imageSmoothingEnabled` to false and otherwise changes only `fillStyle`; it does
 *   not clear the canvas, transform it or change `globalAlpha`;
 * - every shape is filled with `cssColour(PAGE_PALETTE[colour], alpha)`, so it uses only
 *   Page_Palette colours; no stroke is drawn;
 * - rectangles fill the box (x, y, w, h) scaled; ellipses are drawn with `ctx.ellipse`
 *   at the scaled centre and radii; polygons are one closed path through their points,
 *   filled with the nonzero rule, so a ring traced outer circle one way and inner circle
 *   back (the Avatar ring) keeps its hole;
 * - text is drawn from `textBitmap(text)` as the whole-number boxes of `textRects`, so
 *   the lettering has hard edges;
 * - never throws for bad data: a shape with a non-finite number, an unknown colour, a
 *   negative radius or fewer than 3 polygon points is skipped, and non-finite or
 *   non-positive scales paint nothing.
 */
export function paintShapes(
  ctx: CanvasRenderingContext2D,
  shapes: readonly Shape[],
  scaleX: number,
  scaleY: number,
): void {
  ctx.imageSmoothingEnabled = false;
  if (!finite(scaleX, scaleY) || scaleX <= 0 || scaleY <= 0) return;

  for (const shape of shapes) {
    const rgb = PAGE_PALETTE[shape.colour];
    if (rgb === undefined) continue;
    const fill = cssColour(rgb, shape.alpha);

    switch (shape.kind) {
      case 'rect': {
        if (!finite(shape.x, shape.y, shape.w, shape.h)) break;
        ctx.fillStyle = fill;
        ctx.fillRect(shape.x * scaleX, shape.y * scaleY, shape.w * scaleX, shape.h * scaleY);
        break;
      }
      case 'ellipse': {
        if (!finite(shape.cx, shape.cy, shape.rx, shape.ry)) break;
        if (shape.rx < 0 || shape.ry < 0) break;
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.ellipse(
          shape.cx * scaleX,
          shape.cy * scaleY,
          shape.rx * scaleX,
          shape.ry * scaleY,
          0,
          0,
          2 * Math.PI,
        );
        ctx.fill();
        break;
      }
      case 'polygon': {
        const points = shape.points;
        if (points.length < 3) break;
        if (!points.every(([x, y]) => finite(x, y))) break;
        ctx.fillStyle = fill;
        ctx.beginPath();
        points.forEach(([x, y], index) => {
          if (index === 0) ctx.moveTo(x * scaleX, y * scaleY);
          else ctx.lineTo(x * scaleX, y * scaleY);
        });
        ctx.closePath();
        ctx.fill('nonzero');
        break;
      }
      case 'text': {
        const rects = textRects(shape, scaleX, scaleY);
        if (rects.length === 0) break;
        ctx.fillStyle = fill;
        for (const rect of rects) ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        break;
      }
    }
  }
}
