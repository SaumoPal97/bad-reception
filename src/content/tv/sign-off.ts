/**
 * The Sign_Off: the TV closing down for the night when the Displayed_Reading enters
 * stage 5 (Requirement 17.1). Static first, then our own station slate, then the
 * Test_Card. This module is pure: it gives the phase for an elapsed time and lays the
 * slate out as plain shapes, like `testCardLayout`. The renderer does the drawing.
 *
 * The slate is a dark card with a broadcast-wave emblem of our own design (a small
 * lattice mast with a dot at its top and three widening arcs above it) and the
 * `SIGN_OFF_LINES` in the Bitmap_Font, centred. It names no broadcaster, channel or
 * network and copies no real logo (Requirement 17.4, 24.3).
 */

import { GLYPH_HEIGHT, textBitmap } from '../shared/bitmap-font';
import { SIGN_OFF_LINES } from '../shared/messages';
import { TV_PALETTE } from '../shared/palette';
import {
  arcShape,
  cardSide,
  circleShape,
  lineShape,
  rectShape,
  textShape,
  type CardLayout,
  type CardShape,
} from './test-card';

/** What the Sign_Off shows at a moment: full static, the slate, or the Test_Card. */
export type SignOffPhase = 'static' | 'slate' | 'testCard';

/** Elapsed ms at which the static gives way to the slate. */
export const SIGN_OFF_SLATE_MS = 1000;

/** Elapsed ms at which the slate gives way to the Test_Card. */
export const SIGN_OFF_CARD_MS = 3500;

/**
 * The whole Sign_Off in ms: the Test_Card starts at 3500 ms and its 300 ms fade ends at
 * 3800 ms. Requirement 17.1 asks for 2000 to 6000 ms.
 */
export const SIGN_OFF_MS = 3800;

/** The Bitmap_Font scale of the slate's lines when they fit. */
export const SIGN_OFF_SCALE = 4;

/** Below this shorter side the slate is only its background. */
export const MIN_SLATE_SIDE = 40;

/** Rows from the top of one slate line to the top of the next: 7 cap rows and 5 blank. */
const LINE_PITCH_ROWS = 12;

/** Half the angle each emblem arc spans either side of straight up, in radians (40°). */
const ARC_HALF_SPAN = (40 * Math.PI) / 180;

/**
 * The Sign_Off phase `elapsedMs` after it started.
 *
 * Invariants: pure and never throws. `static` before `SIGN_OFF_SLATE_MS` (negative and
 * −Infinity included), `slate` from `SIGN_OFF_SLATE_MS` up to but not including
 * `SIGN_OFF_CARD_MS`, and `testCard` from `SIGN_OFF_CARD_MS` on (+Infinity included).
 * NaN, or a value that is not a number, gives `testCard`, the resting state, so a bad
 * time never replays the sequence. The phase never goes back as the time grows.
 */
export function signOffAt(elapsedMs: number): SignOffPhase {
  if (typeof elapsedMs !== 'number' || Number.isNaN(elapsedMs)) return 'testCard';
  if (elapsedMs < SIGN_OFF_SLATE_MS) return 'static';
  if (elapsedMs < SIGN_OFF_CARD_MS) return 'slate';
  return 'testCard';
}

/**
 * The Sign_Off slate for a Screen of `width` × `height` pixels.
 *
 * Invariants: pure, deterministic and never throws. The size is sanitised with
 * `cardSide`, and the returned `width` and `height` are the sanitised values. The first
 * shape is a `TV_PALETTE.slate` rectangle covering the whole slate; every other shape is
 * `TV_PALETTE.phosphorWhite`, so no colour is Saturated_Red. Every shape lies inside
 * (0, 0)–(width, height), with strokes and line caps included. The emblem and the text
 * are centred horizontally and the block they form is centred vertically. The text runs
 * are exactly the `SIGN_OFF_LINES`, in order, all at one whole scale: `SIGN_OFF_SCALE`
 * when the lines fit in 90 % of the width, else the largest scale that fits; the lines
 * are left out when even 1× does not fit. Below `MIN_SLATE_SIDE` on the shorter side
 * the slate is just the background.
 */
export function signOffSlateLayout(width: number, height: number): CardLayout {
  const w = cardSide(width);
  const h = cardSide(height);
  const shapes: CardShape[] = [...rectShape(0, 0, w, h, TV_PALETTE.slate)];
  if (Math.min(w, h) < MIN_SLATE_SIDE) return { width: w, height: h, shapes };

  const ink = TV_PALETTE.phosphorWhite;
  const e = Math.min(w, h) * 0.02;
  const unit = (n: number): number => Math.max(1, Math.round(n * e));

  // The emblem: three arcs about the mast's top, a dot there, and an A-frame mast below.
  const arcWidth = unit(0.5);
  const radii = [unit(2.2), unit(3.6), unit(5)];
  const outer = Math.max(...radii);
  const dot = unit(0.75);
  const mastWidth = unit(0.35);
  const mastHeight = unit(3.8);
  const spread = unit(1.3);
  const ground = unit(2.6);
  const aboveDot = outer + Math.ceil(arcWidth / 2);
  const emblemHeight = aboveDot + mastHeight + Math.ceil(mastWidth / 2);
  const gap = unit(2.5);

  // The lines: as large as fits, up to SIGN_OFF_SCALE.
  const widths = SIGN_OFF_LINES.map((line) => textBitmap(line).width);
  const widest = Math.max(0, ...widths);
  const textHeight = (s: number): number =>
    ((SIGN_OFF_LINES.length - 1) * LINE_PITCH_ROWS + GLYPH_HEIGHT) * s;
  const fits = (s: number): boolean =>
    widest * s <= w * 0.9 && emblemHeight + gap + textHeight(s) <= h * 0.9;
  let scale = SIGN_OFF_SCALE;
  while (scale >= 1 && !fits(scale)) scale -= 1;
  const showText = scale >= 1 && widest > 0;

  const blockHeight = emblemHeight + (showText ? gap + textHeight(scale) : 0);
  if (blockHeight > h) return { width: w, height: h, shapes };
  const top = Math.floor((h - blockHeight) / 2);
  const cx = Math.floor(w / 2);
  const dotY = top + aboveDot;
  const baseY = dotY + mastHeight;

  const arcFrom = -Math.PI / 2 - ARC_HALF_SPAN;
  const arcTo = -Math.PI / 2 + ARC_HALF_SPAN;
  for (const r of radii) {
    shapes.push(...arcShape(cx, dotY, r, arcFrom, arcTo, arcWidth, ink));
  }
  shapes.push(...circleShape(cx, dotY, dot, ink, 'fill'));
  shapes.push(
    ...lineShape(cx, dotY, cx - spread, baseY, mastWidth, ink),
    ...lineShape(cx, dotY, cx + spread, baseY, mastWidth, ink),
  );
  // Two cross braces where the legs are 45 % and 75 % of the way down.
  for (const f of [0.45, 0.75]) {
    const y = dotY + Math.round(mastHeight * f);
    const half = Math.round(spread * f);
    shapes.push(...lineShape(cx - half, y, cx + half, y, mastWidth, ink));
  }
  shapes.push(...lineShape(cx - ground, baseY, cx + ground, baseY, mastWidth, ink));

  if (showText) {
    const textTop = baseY + Math.ceil(mastWidth / 2) + gap;
    SIGN_OFF_LINES.forEach((line, i) => {
      const lineWidth = (widths[i] ?? 0) * scale;
      const x = cx - Math.floor(lineWidth / 2);
      shapes.push(...textShape(line, x, textTop + i * LINE_PITCH_ROWS * scale, scale, ink));
    });
  }

  return { width: w, height: h, shapes };
}
