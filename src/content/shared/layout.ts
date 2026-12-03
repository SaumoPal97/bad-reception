/**
 * A rectangle in CSS pixels, in whatever coordinate space the caller uses (usually the
 * viewport, as `getBoundingClientRect` gives it). The right edge is `left + width` and the
 * bottom edge is `top + height`.
 */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The gap kept between a placed control and the edge it sits against, in CSS px. */
export const LAYOUT_MARGIN = 8;

/** The Reception_Indicator's size, in CSS px. */
export const INDICATOR_WIDTH = 40;
export const INDICATOR_HEIGHT = 20;

/** The largest box the Reception_Indicator may take (Requirement 20.3), in CSS px. */
export const INDICATOR_MAX_WIDTH = 64;
export const INDICATOR_MAX_HEIGHT = 24;

/** How much of the viewport top the Viewport_Screen leaves uncovered when no masthead is found. */
export const MASTHEAD_FALLBACK_PX = 56;

/** Limits how many times `fitSize` nudges a size down to absorb rounding. */
const FIT_STEPS = 64;

/** A candidate top-left position and its distance from the preferred one. */
interface Spot {
  readonly left: number;
  readonly top: number;
  readonly distance: number;
}

/**
 * The same number, with negative zero turned into positive zero (Requirement 11.7).
 *
 * Snapping with `Math.ceil`, `Math.floor` or `Math.round` of a small negative value, or
 * multiplying 0 by a negative number, gives −0, which `Object.is` and `toEqual`-style
 * checks tell apart from 0. Every box and geometry helper in `src/content/` passes the
 * fields it returns through this.
 *
 * Invariants:
 * - `Object.is(noNegZero(v), -0)` is false for every `v`.
 * - Every other value, NaN and ±Infinity included, is returned unchanged.
 * - Pure and total: never throws.
 */
export function noNegZero(v: number): number {
  return v === 0 ? 0 : v;
}

/**
 * The same box with every field passed through `noNegZero`.
 *
 * Invariants: pure and never throws; no field of the result is −0; every other field
 * value is unchanged.
 */
export function noNegZeroBox(box: Box): Box {
  return {
    left: noNegZero(box.left),
    top: noNegZero(box.top),
    width: noNegZero(box.width),
    height: noNegZero(box.height),
  };
}

function finiteOr0(value: number): number {
  return Number.isFinite(value) ? noNegZero(value) : 0;
}

/** An empty box at the given position, with non-finite coordinates counted as 0. */
function emptyAt(left: number, top: number): Box {
  return { left: finiteOr0(left), top: finiteOr0(top), width: 0, height: 0 };
}

/** True when every field and both far edges are finite and the box has a positive area. */
function isUsable(box: Box): boolean {
  return (
    Number.isFinite(box.left) &&
    Number.isFinite(box.top) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width > 0 &&
    box.height > 0 &&
    Number.isFinite(box.left + box.width) &&
    Number.isFinite(box.top + box.height)
  );
}

function rightOf(box: Box): number {
  return box.left + box.width;
}

function bottomOf(box: Box): number {
  return box.top + box.height;
}

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(Math.max(value, lo), hi);
}

/**
 * The largest size, at most `size`, with `start + size <= limit` in floating point.
 * Never negative; 0 when nothing fits.
 */
function fitSize(start: number, size: number, limit: number): number {
  let s = Math.min(size, limit - start);
  if (!(s > 0)) return 0;
  for (let i = 0; i < FIT_STEPS && start + s > limit; i += 1) {
    s -= Math.max(Number.MIN_VALUE, Math.abs(start + s) * Number.EPSILON);
  }
  return s > 0 && start + s <= limit ? s : 0;
}

/** A box from finite edges, shrunk by rounding error so it never reaches past `right` or `bottom`. */
function boxFromEdges(left: number, top: number, right: number, bottom: number): Box {
  return noNegZeroBox({
    left,
    top,
    width: fitSize(left, right - left, right),
    height: fitSize(top, bottom - top, bottom),
  });
}

/** True when `box` is usable and overlaps the edge rectangle with a positive area. */
function overlapsEdges(
  box: Box,
  left: number,
  top: number,
  right: number,
  bottom: number,
): boolean {
  if (!isUsable(box)) return false;
  return (
    Math.max(left, box.left) < Math.min(right, rightOf(box)) &&
    Math.max(top, box.top) < Math.min(bottom, bottomOf(box))
  );
}

/** True when `inner` lies wholly inside `outer`, edges allowed to touch. */
function inside(inner: Box, outer: Box): boolean {
  return (
    inner.left >= outer.left &&
    inner.top >= outer.top &&
    rightOf(inner) <= rightOf(outer) &&
    bottomOf(inner) <= bottomOf(outer)
  );
}

/**
 * True when the two boxes overlap with a positive area.
 *
 * Invariants:
 * - Boxes that only touch along an edge or at a corner do not intersect.
 * - A box with a zero, negative or non-finite size, or a non-finite position, intersects
 *   nothing, so `intersects` is false whenever either box is empty or broken.
 * - Symmetric: `intersects(a, b) === intersects(b, a)`.
 * - Pure and total: never throws.
 */
export function intersects(a: Box, b: Box): boolean {
  if (!isUsable(a)) return false;
  return overlapsEdges(b, a.left, a.top, rightOf(a), bottomOf(a));
}

/**
 * The part of `box` that media of the given size fills under `object-fit: contain`: the
 * largest rectangle with the media's aspect ratio, centred in the box (letterbox or pillarbox).
 *
 * Invariants:
 * - The result lies inside `box` and is centred in it, up to rounding.
 * - The result touches both left and right edges, or both top and bottom edges, of the box.
 * - If the media size is zero, negative or non-finite (no metadata yet), the result is the
 *   whole box.
 * - If `box` is empty or not finite, the result is an empty box (width and height 0) at the
 *   box's position, with non-finite coordinates counted as 0.
 * - Pure and total: never throws.
 */
export function containRect(box: Box, mediaWidth: number, mediaHeight: number): Box {
  if (!isUsable(box)) return emptyAt(box.left, box.top);
  const mediaOk =
    Number.isFinite(mediaWidth) &&
    Number.isFinite(mediaHeight) &&
    mediaWidth > 0 &&
    mediaHeight > 0;
  if (!mediaOk) return noNegZeroBox(box);

  const scaleX = box.width / mediaWidth;
  const scaleY = box.height / mediaHeight;
  let width = box.width;
  let height = box.height;
  if (scaleX <= scaleY) {
    const fitted = mediaHeight * scaleX;
    height = Number.isFinite(fitted) ? Math.min(box.height, fitted) : box.height;
  } else {
    const fitted = mediaWidth * scaleY;
    width = Number.isFinite(fitted) ? Math.min(box.width, fitted) : box.width;
  }
  const left = box.left + (box.width - width) / 2;
  const top = box.top + (box.height - height) / 2;
  return noNegZeroBox({
    left,
    top,
    width: fitSize(left, width, rightOf(box)),
    height: fitSize(top, height, bottomOf(box)),
  });
}

/**
 * Where the Antenna_Control (a `size` × `size` square) goes on the Screen, clear of the
 * Player_Controls.
 *
 * Candidates, in order: the top-right corner, then the top-left corner, each `LAYOUT_MARGIN`
 * in from the edges; then the same two corners `LAYOUT_MARGIN` below the lowest control box
 * that reaches into the top band where a corner antenna would sit (the Screen's top
 * `LAYOUT_MARGIN + size` px). The first candidate that fits is returned.
 *
 * Invariants:
 * - The result is `null` or a `size` × `size` box inside `screen` that intersects no box in
 *   `controls` (Requirement 10.6).
 * - `null` when the Screen is empty or not finite, when `size` is not a positive finite
 *   number, or when every candidate is outside the Screen or covered by a control.
 * - Empty or broken control boxes are ignored, since they intersect nothing.
 * - Pure and total: never throws.
 */
export function placeAntenna(screen: Box, controls: readonly Box[], size: number): Box | null {
  if (!isUsable(screen) || !Number.isFinite(size) || size <= 0) return null;
  const lefts = [rightOf(screen) - LAYOUT_MARGIN - size, screen.left + LAYOUT_MARGIN];
  const tops = [screen.top + LAYOUT_MARGIN];

  const band: Box = {
    left: screen.left,
    top: screen.top,
    width: screen.width,
    height: LAYOUT_MARGIN + size,
  };
  let lowest = -Infinity;
  for (const control of controls) {
    if (intersects(control, band)) lowest = Math.max(lowest, bottomOf(control));
  }
  if (lowest > -Infinity) tops.push(lowest + LAYOUT_MARGIN);

  for (const top of tops) {
    for (const left of lefts) {
      const candidate: Box = { left, top, width: size, height: size };
      if (
        isUsable(candidate) &&
        inside(candidate, screen) &&
        !controls.some((control) => intersects(candidate, control))
      ) {
        return noNegZeroBox(candidate);
      }
    }
  }
  return null;
}

/**
 * Where the Reception_Indicator goes: a `w` × `h` box (normally `INDICATOR_WIDTH` ×
 * `INDICATOR_HEIGHT`) at the anchor's top right, `LAYOUT_MARGIN` in from its top and right
 * edges, moved inside the viewport. The anchor is the Feed_Region; an empty or broken anchor
 * means the viewport itself.
 *
 * If that spot overlaps a navigation box, the box first moves straight down below that box
 * (`LAYOUT_MARGIN` below it, then flush with it). If no such spot is clear, every position
 * whose left edge is the viewport's left or a navigation box's right edge, and whose top is
 * the viewport's top or a navigation box's bottom edge, is tried, nearest to the preferred
 * spot first. Any clear position can slide left and then up until it meets one of those
 * edges, so this search finds a clear position whenever one exists, up to rounding.
 *
 * Invariants:
 * - The result is `null` or a box inside `viewport`, at most `INDICATOR_MAX_WIDTH` ×
 *   `INDICATOR_MAX_HEIGHT` (larger `w` or `h` are reduced to those), that intersects no box
 *   in `navs` (Requirement 20.3).
 * - `null` when the viewport is empty or not finite, when `w` or `h` is not a positive
 *   finite number, when the box does not fit in the viewport, or when no position inside
 *   the viewport avoids every navigation box.
 * - Empty or broken navigation boxes are ignored, since they intersect nothing.
 * - Pure and total: never throws.
 */
export function placeIndicator(
  anchor: Box,
  navs: readonly Box[],
  viewport: Box,
  w: number,
  h: number,
): Box | null {
  if (!isUsable(viewport)) return null;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  const width = Math.min(w, INDICATOR_MAX_WIDTH);
  const height = Math.min(h, INDICATOR_MAX_HEIGHT);
  if (width > viewport.width || height > viewport.height) return null;

  const base = isUsable(anchor) ? anchor : viewport;
  const viewportRight = rightOf(viewport);
  const viewportBottom = bottomOf(viewport);
  const preferredLeft = clamp(
    rightOf(base) - LAYOUT_MARGIN - width,
    viewport.left,
    viewportRight - width,
  );
  const preferredTop = clamp(base.top + LAYOUT_MARGIN, viewport.top, viewportBottom - height);
  const usableNavs = navs.filter(isUsable);

  const clearAt = (left: number, top: number): Box | null => {
    const candidate: Box = { left, top, width, height };
    if (!isUsable(candidate) || !inside(candidate, viewport)) return null;
    return usableNavs.some((nav) => intersects(candidate, nav)) ? null : noNegZeroBox(candidate);
  };

  const navBottoms = usableNavs.map(bottomOf).sort((a, b) => a - b);
  const downward = [preferredTop];
  for (const navBottom of navBottoms) {
    if (navBottom >= preferredTop) downward.push(navBottom + LAYOUT_MARGIN, navBottom);
  }
  for (const top of downward) {
    const placed = clearAt(preferredLeft, top);
    if (placed !== null) return placed;
  }

  const xs = [viewport.left, ...usableNavs.map(rightOf)];
  const ys = [viewport.top, ...navBottoms];
  const candidates: Spot[] = [];
  for (const left of xs) {
    for (const top of ys) {
      const distance = Math.abs(left - preferredLeft) + Math.abs(top - preferredTop);
      candidates.push({ left, top, distance });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);
  for (const candidate of candidates) {
    const placed = clearAt(candidate.left, candidate.top);
    if (placed !== null) return placed;
  }
  return null;
}

/**
 * The rectangle left of `area` after cutting each box in `avoid` away. For each avoid box
 * that overlaps what is left, the rectangle keeps the one side of that box (above, below,
 * left of or right of it) with the most area, in that order on a tie. Later cuts only
 * shrink the rectangle, so earlier boxes stay clear.
 *
 * Invariants:
 * - The result lies inside `area` and intersects no box in `avoid` (Requirements 13.1, 22.4).
 * - The result may be empty (width or height 0); an empty result intersects nothing.
 * - With no overlapping avoid box, the result is `area` itself, up to rounding.
 * - Empty or broken avoid boxes are ignored. An empty or broken `area` gives an empty box at
 *   its position, with non-finite coordinates counted as 0.
 * - Pure and total: never throws.
 */
export function cutAround(area: Box, avoid: readonly Box[]): Box {
  if (!isUsable(area)) return emptyAt(area.left, area.top);
  let left = area.left;
  let top = area.top;
  let right = rightOf(area);
  let bottom = bottomOf(area);

  for (const box of avoid) {
    if (!(right > left && bottom > top)) break;
    if (!overlapsEdges(box, left, top, right, bottom)) continue;
    const boxRight = rightOf(box);
    const boxBottom = bottomOf(box);
    const width = right - left;
    const height = bottom - top;
    const keepAbove = Math.max(0, box.top - top) * width;
    const keepBelow = Math.max(0, bottom - boxBottom) * width;
    const keepLeft = Math.max(0, box.left - left) * height;
    const keepRight = Math.max(0, right - boxRight) * height;
    const best = Math.max(keepAbove, keepBelow, keepLeft, keepRight);
    if (!(best > 0)) {
      right = left;
      bottom = top;
      break;
    }
    if (best === keepAbove) bottom = box.top;
    else if (best === keepBelow) top = boxBottom;
    else if (best === keepLeft) right = box.left;
    else left = boxRight;
  }

  if (!(right > left && bottom > top)) return emptyAt(left, top);
  return boxFromEdges(left, top, right, bottom);
}

/**
 * The Viewport_Screen: the viewport minus the YouTube masthead and side guide.
 *
 * The top moves below the masthead when a masthead box is given and overlaps the viewport,
 * and stays at the viewport's top when the masthead is found but lies outside the viewport.
 * When the masthead is missing (null, empty or broken), the top moves down by
 * `MASTHEAD_FALLBACK_PX`. The left then moves past the side guide's right edge when the
 * guide overlaps what is left.
 *
 * Invariants:
 * - The result intersects neither the masthead nor the guide (Requirement 16.3).
 * - When the masthead is missing, the result's top is at least `MASTHEAD_FALLBACK_PX` below
 *   the viewport's top.
 * - The result is inside the viewport when it is not empty; it is empty (width and height 0)
 *   when nothing is left, or when the viewport is empty or broken.
 * - Pure and total: never throws.
 */
export function viewportScreenBox(viewport: Box, masthead: Box | null, guide: Box | null): Box {
  if (!isUsable(viewport)) return emptyAt(viewport.left, viewport.top);
  const right = rightOf(viewport);
  const bottom = bottomOf(viewport);
  let left = viewport.left;
  let top = viewport.top + MASTHEAD_FALLBACK_PX;
  if (masthead !== null && isUsable(masthead)) {
    top = overlapsEdges(masthead, left, viewport.top, right, bottom)
      ? Math.max(viewport.top, bottomOf(masthead))
      : viewport.top;
  }
  if (top >= bottom) return emptyAt(left, top);

  if (guide !== null && overlapsEdges(guide, left, top, right, bottom)) {
    left = Math.max(left, rightOf(guide));
  }
  if (left >= right) return emptyAt(left, top);
  return boxFromEdges(left, top, right, bottom);
}
