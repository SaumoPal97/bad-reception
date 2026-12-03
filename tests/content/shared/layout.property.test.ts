import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  cutAround,
  placeAntenna,
  placeIndicator,
  viewportScreenBox,
  type Box,
} from '../../../src/content/shared/layout';
import { PROPERTY_RUNS, anyBoxArb, anyBoxListArb, boxArb } from '../arbitraries';

/** The largest Reception_Indicator box (Requirement 20.3), in CSS px. */
const MAX_INDICATOR_WIDTH = 64;
const MAX_INDICATOR_HEIGHT = 24;

/** How far down the Viewport_Screen starts when no masthead is found (Requirement 16.3). */
const MASTHEAD_FALLBACK = 56;

/** True when the box has finite fields and far edges and a positive area. */
function usable(box: Box): boolean {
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

/** True when both boxes are usable and share a positive area; touching edges do not count. */
function overlaps(a: Box, b: Box): boolean {
  if (!usable(a) || !usable(b)) return false;
  return (
    Math.max(a.left, b.left) < Math.min(a.left + a.width, b.left + b.width) &&
    Math.max(a.top, b.top) < Math.min(a.top + a.height, b.top + b.height)
  );
}

/** True when `inner` lies wholly inside `outer`, edges allowed to touch. */
function within(inner: Box, outer: Box): boolean {
  return (
    inner.left >= outer.left &&
    inner.top >= outer.top &&
    inner.left + inner.width <= outer.left + outer.width &&
    inner.top + inner.height <= outer.top + outer.height
  );
}

/** Asserts the box overlaps none of `others` (broken ones intersect nothing). */
function expectClearOf(box: Box, others: readonly Box[]): void {
  for (const other of others) {
    expect(overlaps(box, other)).toBe(false);
  }
}

const unitArb: fc.Arbitrary<number> = fc.double({ min: 0, max: 1, noNaN: true });

/** Up to 8 boxes placed inside `outer`, so they often cover the spots a placement wants. */
function boxesInside(outer: Box): fc.Arbitrary<readonly Box[]> {
  return fc
    .array(fc.record({ x: unitArb, y: unitArb, w: unitArb, h: unitArb }), { maxLength: 8 })
    .map((parts) =>
      parts.map((p) => ({
        left: outer.left + p.x * outer.width,
        top: outer.top + p.y * outer.height,
        width: p.w * outer.width * (1 - p.x),
        height: p.h * outer.height * (1 - p.y),
      })),
    );
}

/** A Screen, viewport or area, and the boxes a placement inside it must avoid. */
interface OuterWithBoxes {
  readonly outer: Box;
  readonly boxes: readonly Box[];
}

/** An outer box with boxes of any kind, or with boxes inside it. */
const outerWithBoxesArb: fc.Arbitrary<OuterWithBoxes> = fc.oneof(
  fc.record({ outer: anyBoxArb, boxes: anyBoxListArb }),
  boxArb.chain((outer) =>
    fc
      .tuple(boxesInside(outer), anyBoxListArb)
      .map(([inner, others]) => ({ outer, boxes: [...inner, ...others] })),
  ),
);

/** A size for a placed control: ordinary, around the limits, and broken values. */
const placeSizeArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 1, max: 200 }),
  fc.double({ min: 0.5, max: 400, noNaN: true }),
  fc.constantFrom(20, 24, 25, 40, 44, 64, 65, 0, -1, NaN, Infinity, -Infinity),
);

describe("Property 20: Controls, indicator and panels stay clear of the site's own controls", () => {
  // Feature: reception-effects, Property 20: Controls, indicator and panels stay clear of the
  // site's own controls (placeAntenna returns null or a box inside the Screen clear of every
  // control box)
  // Validates: Requirements 10.6, 13.1, 16.3, 20.3, 22.4
  it('placeAntenna gives null or a size × size box in the Screen clear of controls', () => {
    fc.assert(
      fc.property(outerWithBoxesArb, placeSizeArb, ({ outer: screen, boxes: controls }, size) => {
        const placed = placeAntenna(screen, controls, size);
        if (placed === null) return;
        expect(placed.width).toBe(size);
        expect(placed.height).toBe(size);
        expect(within(placed, screen)).toBe(true);
        expectClearOf(placed, controls);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 20: Controls, indicator and panels stay clear of the
  // site's own controls (placeIndicator returns null or a box of at most 64 × 24 inside the
  // viewport clear of every navigation box)
  // Validates: Requirements 10.6, 13.1, 16.3, 20.3, 22.4
  it('placeIndicator gives null or a small box in the viewport clear of navigation', () => {
    fc.assert(
      fc.property(
        anyBoxArb,
        outerWithBoxesArb,
        placeSizeArb,
        placeSizeArb,
        (anchor, { outer: viewport, boxes: navs }, w, h) => {
          const placed = placeIndicator(anchor, navs, viewport, w, h);
          if (placed === null) return;
          expect(placed.width).toBeGreaterThan(0);
          expect(placed.height).toBeGreaterThan(0);
          expect(placed.width).toBeLessThanOrEqual(MAX_INDICATOR_WIDTH);
          expect(placed.height).toBeLessThanOrEqual(MAX_INDICATOR_HEIGHT);
          expect(within(placed, viewport)).toBe(true);
          expectClearOf(placed, navs);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 20: Controls, indicator and panels stay clear of the
  // site's own controls (cutAround returns a box inside the area clear of every avoid box)
  // Validates: Requirements 10.6, 13.1, 16.3, 20.3, 22.4
  it('cutAround returns a box inside the area that overlaps no avoid box', () => {
    fc.assert(
      fc.property(outerWithBoxesArb, ({ outer: area, boxes: avoid }) => {
        const left = cutAround(area, avoid);
        if (usable(area)) expect(within(left, area)).toBe(true);
        expectClearOf(left, avoid);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 20: Controls, indicator and panels stay clear of the
  // site's own controls (viewportScreenBox overlaps neither the masthead nor the guide, and
  // starts at least 56 px down when the masthead is missing)
  // Validates: Requirements 10.6, 13.1, 16.3, 20.3, 22.4
  it('viewportScreenBox avoids the masthead and guide and falls back 56 px down', () => {
    fc.assert(
      fc.property(
        anyBoxArb,
        fc.option(anyBoxArb, { nil: null }),
        fc.option(anyBoxArb, { nil: null }),
        (viewport, masthead, guide) => {
          const screen = viewportScreenBox(viewport, masthead, guide);
          if (masthead !== null) expect(overlaps(screen, masthead)).toBe(false);
          if (guide !== null) expect(overlaps(screen, guide)).toBe(false);
          const mastheadMissing = masthead === null || !usable(masthead);
          if (mastheadMissing && usable(viewport)) {
            expect(screen.top).toBeGreaterThanOrEqual(viewport.top + MASTHEAD_FALLBACK);
          }
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
