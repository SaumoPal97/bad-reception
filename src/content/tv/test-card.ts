/**
 * The Test_Card shown at TV stage 5: our own engineering card, returned as plain shapes so
 * it can be checked in Node and drawn by any renderer (Requirement 17.4, 17.5, 24.3).
 *
 * The card is a 4 × 3 grid of tiles inside a thin card-white frame:
 *
 * ```
 *   +-----------+-----------+-----------+-----------+
 *   | grating   | slate     | ochre     | dusty     |
 *   | (vertical)| blue      |           | teal      |
 *   +-----------+-----------+-----------+-----------+
 *   | brick     | framed panel: TV line |  sage     |
 *   |           | drawing, caption plate|           |
 *   +-----------+-----------------------+-----------+
 *   | two-way grey wedge, 8 steps       | grating   |
 *   |                                   | (horiz.)  |
 *   +-----------------------------------+-----------+
 * ```
 *
 * Registration ticks mark the midpoints of the frame's four edges. Warm tones (ochre,
 * brick) and cool tones (slate blue, dusty teal, sage) are spread so neither side is
 * heavier, and the two gratings sit in opposite corners. The card has no full-height
 * colour bars and no circle over a grid, so it copies no published pattern, and it holds
 * no photograph and no name. Every colour comes from `TEST_CARD_PALETTE` or `GREY_WEDGE`.
 *
 * All coordinates are whole pixels in the card's own space, (0, 0) at the top left and
 * (width, height) at the bottom right, so a renderer drawing at that size gets crisp edges.
 */

import { GLYPH_HEIGHT, textBitmap } from '../shared/bitmap-font';
import type { Rgb } from '../shared/colour';
import { TEST_CARD_CAPTION } from '../shared/messages';
import { GREY_WEDGE, TEST_CARD_PALETTE } from '../shared/palette';

/**
 * An axis-aligned rectangle from (x, y), `w` wide and `h` tall. `lineWidth` 0 means
 * filled; above 0 means an outline of that width drawn inside the rectangle's edge.
 * `radius` rounds the corners (0 for square corners) and is at most half the shorter side.
 */
export interface RectShape {
  readonly kind: 'rect';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly colour: Rgb;
  readonly radius: number;
  readonly lineWidth: number;
}

/** A straight line from (x1, y1) to (x2, y2), `width` wide, with round caps. */
export interface LineShape {
  readonly kind: 'line';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly width: number;
  readonly colour: Rgb;
}

/**
 * A circle of radius `r` about (cx, cy), filled, or stroked with an outline
 * `lineWidth` wide drawn inside the radius, so its outer edge is at `r`.
 */
export interface CircleShape {
  readonly kind: 'circle';
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly colour: Rgb;
  readonly paint: 'fill' | 'stroke';
  readonly lineWidth: number;
}

/**
 * An open arc of radius `r` about (cx, cy), stroked `lineWidth` wide and centred on the
 * radius, from `startAngle` to `endAngle` in radians. Angles follow Canvas 2D: 0 points
 * right and angles grow clockwise on screen, so −π/2 points straight up.
 */
export interface ArcShape {
  readonly kind: 'arc';
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly startAngle: number;
  readonly endAngle: number;
  readonly lineWidth: number;
  readonly colour: Rgb;
}

/**
 * One line of Bitmap_Font text. Its top-left pixel is at (x, y) and every font pixel is a
 * `scale` × `scale` square, so it covers `textBitmap(text).width × scale` by
 * `GLYPH_HEIGHT × scale` pixels. `text` is always one of the Messages.
 */
export interface TextRun {
  readonly kind: 'text';
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly colour: Rgb;
}

/** Any shape of a card layout. */
export type CardShape = RectShape | LineShape | CircleShape | ArcShape | TextRun;

/** A full-Screen card: its size and its shapes, in paint order (first is lowest). */
export interface CardLayout {
  readonly width: number;
  readonly height: number;
  readonly shapes: readonly CardShape[];
}

/** Tile columns and rows of the Test_Card grid. */
export const TEST_CARD_COLS = 4;
export const TEST_CARD_ROWS = 3;

/** Below this size the card is only its background: there is no room for tiles. */
export const MIN_CARD_WIDTH = 48;
export const MIN_CARD_HEIGHT = 36;

/** The largest card side honoured, so a huge size cannot produce a huge layout. */
export const MAX_CARD_SIDE = 16384;

/** Rows of the Bitmap_Font's cap height; the caption is all capitals. */
const CAP_ROWS = 7;

/** The TV line drawing is designed in a 100 × 80 unit space and scaled to fit. */
const TV_W = 100;
const TV_H = 80;

/** The TV drawing is left out when it would be narrower than this, in pixels. */
const MIN_DRAWING_PX = 24;

const INK = TEST_CARD_PALETTE.cardWhite;

/** A rectangle in card pixels, used while laying out. */
interface Area {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * A card side in whole pixels.
 *
 * Invariants: pure and never throws; a value that is not finite or is below 1 gives 1;
 * any other value is rounded down and capped at `MAX_CARD_SIDE`.
 */
export function cardSide(n: number): number {
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 1) return 1;
  return Math.min(MAX_CARD_SIDE, Math.floor(n));
}

/**
 * A rectangle shape, or nothing when it has no area.
 *
 * Invariants: pure and never throws; returns an empty list unless `w > 0` and `h > 0`;
 * otherwise one RectShape with the given box and colour, `lineWidth` at least 0 (0 when
 * not given or not finite) and `radius` clamped to 0..min(w, h)/2.
 */
export function rectShape(
  x: number,
  y: number,
  w: number,
  h: number,
  colour: Rgb,
  options: { readonly radius?: number; readonly lineWidth?: number } = {},
): RectShape[] {
  if (!(w > 0 && h > 0)) return [];
  const radius = finiteOr(options.radius, 0);
  const lineWidth = finiteOr(options.lineWidth, 0);
  return [
    {
      kind: 'rect',
      x,
      y,
      w,
      h,
      colour,
      radius: Math.min(Math.max(0, radius), Math.min(w, h) / 2),
      lineWidth: Math.max(0, lineWidth),
    },
  ];
}

/**
 * A line shape, or nothing when it has no width.
 *
 * Invariants: pure and never throws; returns an empty list unless `width > 0`;
 * otherwise one LineShape with exactly the given points, width and colour.
 */
export function lineShape(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  colour: Rgb,
): LineShape[] {
  if (!(width > 0)) return [];
  return [{ kind: 'line', x1, y1, x2, y2, width, colour }];
}

/**
 * A circle shape, or nothing when it has no radius.
 *
 * Invariants: pure and never throws; returns an empty list unless `r > 0`; otherwise
 * one CircleShape. A stroked circle's `lineWidth` is at least 1 and at most `r`.
 */
export function circleShape(
  cx: number,
  cy: number,
  r: number,
  colour: Rgb,
  paint: 'fill' | 'stroke',
  lineWidth = 0,
): CircleShape[] {
  if (!(r > 0)) return [];
  const stroke = paint === 'stroke' ? Math.min(r, Math.max(1, finiteOr(lineWidth, 1))) : 0;
  return [{ kind: 'circle', cx, cy, r, colour, paint, lineWidth: stroke }];
}

/**
 * An arc shape, or nothing when it has no radius or no width.
 *
 * Invariants: pure and never throws; returns an empty list unless `r > 0` and
 * `lineWidth > 0`; otherwise one ArcShape with exactly the given values.
 */
export function arcShape(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
  lineWidth: number,
  colour: Rgb,
): ArcShape[] {
  if (!(r > 0 && lineWidth > 0)) return [];
  return [{ kind: 'arc', cx, cy, r, startAngle, endAngle, lineWidth, colour }];
}

/**
 * A Bitmap_Font text run, or nothing when it would draw nothing.
 *
 * Invariants: pure and never throws; returns an empty list unless `scale` is a whole
 * number of at least 1 and the text has a width; otherwise one TextRun with exactly
 * the given values. Callers pass only Messages as `text`.
 */
export function textShape(
  text: string,
  x: number,
  y: number,
  scale: number,
  colour: Rgb,
): TextRun[] {
  if (!(Number.isInteger(scale) && scale >= 1) || textBitmap(text).width < 1) return [];
  return [{ kind: 'text', text, x, y, scale, colour }];
}

/** `value` when it is a finite number, else `fallback`. */
function finiteOr(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The area shrunk by `pad` on every side; it may come out empty. */
function inset(a: Area, pad: number): Area {
  return { x: a.x + pad, y: a.y + pad, w: a.w - 2 * pad, h: a.h - 2 * pad };
}

/** The whole area filled with one colour. */
function fill(a: Area, colour: Rgb, radius = 0): RectShape[] {
  return rectShape(a.x, a.y, a.w, a.h, colour, { radius });
}

/**
 * A line-pair resolution grating: three bands of card-white bars on a dark ground, with
 * bars and gaps of 1, 2 and 3 × `pitch` pixels. `vertical` bars are stacked in bands from
 * top to bottom; horizontal bars sit in bands from left to right. Every bar is whole and
 * the bars are centred in their band.
 */
function grating(a: Area, pitch: number, vertical: boolean): CardShape[] {
  const out: CardShape[] = [...fill(a, TEST_CARD_PALETTE.gratingDark)];
  const inner = inset(a, Math.max(1, Math.round(Math.min(a.w, a.h) * 0.12)));
  const across = vertical ? inner.h : inner.w;
  const along = vertical ? inner.w : inner.h;
  const gap = Math.max(1, Math.round(across * 0.08));
  const band = Math.floor((across - 2 * gap) / 3);
  if (band < 1 || along < 1) return out;

  for (let i = 0; i < 3; i += 1) {
    const p = pitch * (i + 1);
    const bars = Math.floor((along + p) / (2 * p));
    if (bars < 1) continue;
    const start = (vertical ? inner.y : inner.x) + i * (band + gap);
    const first = (vertical ? inner.x : inner.y) + Math.floor((along - (2 * bars - 1) * p) / 2);
    for (let b = 0; b < bars; b += 1) {
      const at = first + 2 * b * p;
      out.push(
        ...(vertical ? rectShape(at, start, p, band, INK) : rectShape(start, at, band, p, INK)),
      );
    }
  }
  return out;
}

/**
 * A two-way grey wedge: eight steps from dark to light along the top seven tenths, and the
 * same steps reversed along the bottom, so every step meets its opposite at a hard edge.
 */
function greyWedge(a: Area): RectShape[] {
  const steps = GREY_WEDGE.length;
  const split = Math.round(a.h * 0.7);
  return GREY_WEDGE.flatMap((colour, i) => {
    const left = a.x + Math.round((i * a.w) / steps);
    const right = a.x + Math.round(((i + 1) * a.w) / steps);
    const reverse = GREY_WEDGE[steps - 1 - i] ?? colour;
    return [
      ...rectShape(left, a.y, right - left, split, colour),
      ...rectShape(left, a.y + split, right - left, a.h - split, reverse),
    ];
  });
}

/**
 * The caption on its dark plate, centred near the bottom of `c`, at the largest whole
 * scale that fits. Gives no shapes and `top` null when even 1× does not fit.
 */
function captionPlate(c: Area): { readonly shapes: CardShape[]; readonly top: number | null } {
  const textW = textBitmap(TEST_CARD_CAPTION).width;
  const below = Math.round(c.h * 0.08);
  let scale = Math.floor(Math.min((c.w * 0.62) / textW, (c.h * 0.12) / CAP_ROWS));
  // The plate is the text plus 4 font pixels each side, and 2 font pixels above the caps;
  // below the caps the glyphs' 2 descender rows are blank, so the margins match.
  const plateW = (s: number): number => (textW + 8) * s;
  const plateH = (s: number): number => (GLYPH_HEIGHT + 2) * s;
  while (scale >= 1 && (plateW(scale) > c.w || plateH(scale) + below > c.h * 0.4)) scale -= 1;
  if (!(scale >= 1) || textW < 1) return { shapes: [], top: null };

  const x = c.x + Math.floor((c.w - plateW(scale)) / 2);
  const y = c.y + c.h - below - plateH(scale);
  return {
    shapes: [
      ...rectShape(x, y, plateW(scale), plateH(scale), TEST_CARD_PALETTE.plate, { radius: scale }),
      ...textShape(TEST_CARD_CAPTION, x + 4 * scale, y + 2 * scale, scale, INK),
    ],
    top: y,
  };
}

/**
 * A line drawing of a small mid-century TV set with rabbit ears, centred in `box`: a
 * rounded cabinet, a dark rounded screen with a corner glint, a tuning knob with a pointer,
 * a smaller knob, a speaker grille, splayed legs, and two antenna rods with ball tips.
 */
function tvDrawing(box: Area): CardShape[] {
  const u = Math.min(box.w / TV_W, box.h / TV_H);
  if (!(u * TV_W >= MIN_DRAWING_PX)) return [];
  const ox = box.x + Math.round((box.w - TV_W * u) / 2);
  const oy = box.y + Math.round((box.h - TV_H * u) / 2);
  const px = (x: number): number => ox + Math.round(x * u);
  const py = (y: number): number => oy + Math.round(y * u);
  const len = (n: number): number => Math.max(1, Math.round(n * u));
  const lw = len(1.1);
  const glint = Math.max(1, Math.round(lw * 0.8));
  const area = (x1: number, y1: number, x2: number, y2: number): Area => ({
    x: px(x1),
    y: py(y1),
    w: px(x2) - px(x1),
    h: py(y2) - py(y1),
  });
  const cabinet = area(12, 30, 88, 72);
  const screen = area(18, 35, 64, 67);
  const base = area(42, 25, 58, 31);

  return [
    // Rabbit ears: two rods in a V from the base, each ending in a ball tip.
    ...lineShape(px(50), py(27), px(29), py(5), lw, INK),
    ...lineShape(px(50), py(27), px(73), py(4), lw, INK),
    ...circleShape(px(29), py(5), len(2.2), INK, 'fill'),
    ...circleShape(px(73), py(4), len(2.2), INK, 'fill'),
    ...fill(base, INK, len(2.5)),
    // Cabinet and screen.
    ...rectShape(cabinet.x, cabinet.y, cabinet.w, cabinet.h, INK, {
      radius: len(5),
      lineWidth: lw,
    }),
    ...fill(screen, TEST_CARD_PALETTE.plate, len(7)),
    ...rectShape(screen.x, screen.y, screen.w, screen.h, INK, { radius: len(7), lineWidth: lw }),
    ...arcShape(px(26), py(43), len(4), Math.PI, 1.5 * Math.PI, glint, INK),
    // Controls: tuning knob with its pointer, a smaller knob, and the speaker grille.
    ...circleShape(px(76), py(44), len(5), INK, 'stroke', lw),
    ...lineShape(px(76), py(44), px(78.5), py(40), lw, INK),
    ...circleShape(px(76), py(56), len(3.2), INK, 'stroke', lw),
    ...lineShape(px(70), py(62), px(82), py(62), lw, INK),
    ...lineShape(px(70), py(65), px(82), py(65), lw, INK),
    ...lineShape(px(70), py(68), px(82), py(68), lw, INK),
    // Splayed legs.
    ...lineShape(px(24), py(72), px(19), py(79), lw, INK),
    ...lineShape(px(76), py(72), px(81), py(79), lw, INK),
  ];
}

/**
 * The centre panel: a dark ground, an inner card-white frame, the TV drawing, and the
 * caption plate below it.
 */
function centrePanel(a: Area, rule: number): CardShape[] {
  const out: CardShape[] = [...fill(a, TEST_CARD_PALETTE.panel)];
  const frame = inset(a, Math.max(1, Math.round(Math.min(a.w, a.h) * 0.06)));
  out.push(...rectShape(frame.x, frame.y, frame.w, frame.h, INK, { lineWidth: rule }));

  const c = inset(frame, rule);
  const caption = captionPlate(c);
  const padY = Math.round(c.h * 0.08);
  const padX = Math.round(c.w * 0.06);
  const top = c.y + padY;
  const bottom = caption.top === null ? c.y + c.h - padY : caption.top - Math.round(c.h * 0.05);
  out.push(...tvDrawing({ x: c.x + padX, y: top, w: c.w - 2 * padX, h: bottom - top }));
  out.push(...caption.shapes);
  return out;
}

/**
 * The Test_Card for a Screen of `width` × `height` pixels.
 *
 * Invariants: pure, deterministic and never throws. The size is sanitised with
 * `cardSide`, and the returned `width` and `height` are the sanitised values. The first
 * shape is a background rectangle covering the whole card. Every shape lies inside
 * (0, 0)–(width, height), with strokes and line caps included. Every colour is from
 * `TEST_CARD_PALETTE` or `GREY_WEDGE`, so none is Saturated_Red. The only text run is
 * `TEST_CARD_CAPTION` at a whole scale, and it is left out when even 1× does not fit.
 * Below `MIN_CARD_WIDTH` × `MIN_CARD_HEIGHT` the card is just the background. The card
 * has no full-height colour bars and no circle over a grid.
 */
export function testCardLayout(width: number, height: number): CardLayout {
  const w = cardSide(width);
  const h = cardSide(height);
  const shapes: CardShape[] = [...rectShape(0, 0, w, h, TEST_CARD_PALETTE.background)];
  if (w < MIN_CARD_WIDTH || h < MIN_CARD_HEIGHT) return { width: w, height: h, shapes };

  const short = Math.min(w, h);
  const margin = Math.max(2, Math.round(short * 0.045));
  const rule = Math.max(1, Math.round(short / 400));
  const pitch = Math.max(1, Math.floor(short / 540));
  const grid: Area = { x: margin, y: margin, w: w - 2 * margin, h: h - 2 * margin };
  const colEdge = (i: number): number => grid.x + Math.round((i * grid.w) / TEST_CARD_COLS);
  const rowEdge = (j: number): number => grid.y + Math.round((j * grid.h) / TEST_CARD_ROWS);
  // Each tile is laid over the card-white grid with a rule-wide gap on its top and left
  // (and on its right and bottom at the frame), so the gaps form the frame and the rules.
  const tile = (col: number, row: number, cols = 1, rows = 1): Area => {
    const left = colEdge(col) + rule;
    const top = rowEdge(row) + rule;
    const right =
      col + cols >= TEST_CARD_COLS ? colEdge(TEST_CARD_COLS) - rule : colEdge(col + cols);
    const bottom =
      row + rows >= TEST_CARD_ROWS ? rowEdge(TEST_CARD_ROWS) - rule : rowEdge(row + rows);
    return { x: left, y: top, w: right - left, h: bottom - top };
  };

  // Frame and rules.
  shapes.push(...fill(grid, INK));

  // Registration ticks at the midpoints of the frame's edges, reaching out into the margin.
  const tick = Math.max(1, Math.round(margin * 0.6));
  const midX = colEdge(2);
  const midY = grid.y + Math.round(grid.h / 2) - Math.floor(rule / 2);
  shapes.push(
    ...rectShape(midX, margin - tick, rule, tick, INK),
    ...rectShape(midX, h - margin, rule, tick, INK),
    ...rectShape(margin - tick, midY, tick, rule, INK),
    ...rectShape(w - margin, midY, tick, rule, INK),
  );

  // Top row: grating, then three colour blocks.
  shapes.push(...grating(tile(0, 0), pitch, true));
  shapes.push(...fill(tile(1, 0), TEST_CARD_PALETTE.slateBlue));
  shapes.push(...fill(tile(2, 0), TEST_CARD_PALETTE.ochre));
  shapes.push(...fill(tile(3, 0), TEST_CARD_PALETTE.dustyTeal));
  // Middle row: colour block, the framed TV panel across two tiles, colour block.
  shapes.push(...fill(tile(0, 1), TEST_CARD_PALETTE.brick));
  shapes.push(...centrePanel(tile(1, 1, 2, 1), rule));
  shapes.push(...fill(tile(3, 1), TEST_CARD_PALETTE.sage));
  // Bottom row: the grey wedge across three tiles, then the second grating.
  shapes.push(...greyWedge(tile(0, 2, 3, 1)));
  shapes.push(...grating(tile(3, 2), pitch, false));

  return { width: w, height: h, shapes };
}
