import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PANEL_MARGIN_PX,
  panelLayout,
  searchingPanelLayout,
} from '../../../src/content/phone/panels';
import { phoneFeedArea } from '../../../src/content/phone/renderer';
import {
  containRect,
  cutAround,
  placeAntenna,
  placeIndicator,
  viewportScreenBox,
  type Box,
} from '../../../src/content/shared/layout';
import { fitViewportScreen } from '../../../src/content/tv/renderer';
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

/** Asserts no field of the box is −0 (Requirement 11.7). */
function expectNoNegZero(box: Box | null): void {
  if (box === null) return;
  for (const v of [box.left, box.top, box.width, box.height]) {
    expect(Object.is(v, -0)).toBe(false);
  }
}

/** A coordinate at, just around or straddling 0, where snapping can give −0. */
const nearZeroArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, -0, 1e-9, -1e-9, -0.1, -0.25, -0.4, -0.5, -1),
  fc.double({ min: -2, max: 2, noNaN: true }),
);

/** A box at or straddling 0, with small, ordinary and empty sizes. */
const nearZeroBoxArb: fc.Arbitrary<Box> = fc.record({
  left: nearZeroArb,
  top: nearZeroArb,
  width: fc.oneof(nearZeroArb, fc.double({ min: 0.5, max: 4000, noNaN: true })),
  height: fc.oneof(nearZeroArb, fc.double({ min: 0.5, max: 4000, noNaN: true })),
});

/** Boxes near 0 and boxes of any kind. */
const geometryBoxArb: fc.Arbitrary<Box> = fc.oneof(nearZeroBoxArb, anyBoxArb);

/** Device pixel ratios from 0.5 to 4, with the common ones over-represented. */
const dprArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0.5, 1, 1.25, 1.5, 2, 3, 4),
  fc.double({ min: 0.5, max: 4, noNaN: true }),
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

  // Feature: reception-effects, Property 20: Controls, indicator and panels stay clear of the
  // site's own controls (no field of a box returned by the layout functions, phoneFeedArea or
  // fitViewportScreen is −0, for boxes at or straddling 0 and ratios from 0.5 to 4)
  // Validates: Requirements 11.7, 16.3
  it('no returned box field is negative zero', () => {
    fc.assert(
      fc.property(
        geometryBoxArb,
        geometryBoxArb,
        fc.array(geometryBoxArb, { maxLength: 4 }),
        dprArb,
        placeSizeArb,
        (a, b, boxes, dpr, size) => {
          expectNoNegZero(containRect(a, size, size));
          expectNoNegZero(cutAround(a, boxes));
          expectNoNegZero(viewportScreenBox(a, b, boxes[0] ?? null));
          expectNoNegZero(placeAntenna(a, boxes, size));
          expectNoNegZero(placeIndicator(b, boxes, a, size, size));
          expectNoNegZero(phoneFeedArea(b, a, boxes, dpr));
          expectNoNegZero(fitViewportScreen(a, dpr));
          const searching = searchingPanelLayout(a, dpr);
          expectNoNegZero(searching.fill);
          if (searching.inner !== null) {
            const { box, content, glyph, text } = searching.inner;
            for (const part of [box, content, glyph, text]) expectNoNegZero(part);
          }
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 20: Controls, indicator and panels stay clear of the
  // site's own controls (searchingPanelLayout gives no inner panel exactly when it does not
  // fit at scale 1, or one inside the feed area, centred to one device pixel, at an integer
  // scale from 1 to 3, holding the glyph row and Message with 4 × scale px of padding)
  // Validates: Requirements 11.7, 22.5, 22.6, 22.7
  it('searchingPanelLayout centres a padded inner panel inside the feed area, or none', () => {
    const { bitmap } = panelLayout('searching');
    const tol = 1e-6;
    const areaArb: fc.Arbitrary<Box> = fc.record({
      left: fc.oneof(nearZeroArb, fc.integer({ min: -200, max: 2000 })),
      top: fc.oneof(nearZeroArb, fc.integer({ min: -200, max: 2000 })),
      width: fc.oneof(
        fc.integer({ min: 0, max: 2000 }),
        fc.double({ min: 0, max: 2000, noNaN: true }),
        fc.constantFrom(-1, NaN, Infinity),
      ),
      height: fc.oneof(
        fc.integer({ min: 0, max: 1200 }),
        fc.double({ min: 0, max: 1200, noNaN: true }),
        fc.constantFrom(-1, NaN, Infinity),
      ),
    });
    fc.assert(
      fc.property(areaArb, dprArb, (area, dpr) => {
        const { fill, inner } = searchingPanelLayout(area, dpr);
        const w = Number.isFinite(area.width) && area.width > 0 ? area.width : 0;
        const h = Number.isFinite(area.height) && area.height > 0 ? area.height : 0;
        expect(fill).toEqual({ left: 0, top: 0, width: w, height: h });
        // Scale 1: 1 px border and 4 px padding on each side, 8 px margin, and up to one
        // device pixel of rounding on each axis.
        const minW = bitmap.width + 2 * (1 + 4) + 2 * PANEL_MARGIN_PX;
        const minH = bitmap.height + 2 * (1 + 4) + 2 * PANEL_MARGIN_PX;
        const slack = 2 / dpr;
        if (inner === null) {
          expect(w < minW + slack || h < minH + slack).toBe(true);
          return;
        }
        expect(w).toBeGreaterThanOrEqual(minW - tol);
        expect(h).toBeGreaterThanOrEqual(minH - tol);
        const { scale, border, padding, box, content, glyph, text } = inner;
        expect([1, 2, 3]).toContain(scale);
        expect(border).toBe(scale >= 2 ? 2 : 1);
        expect(padding).toBe(4 * scale);
        // Inside the feed area.
        const fillBox: Box = { left: 0, top: 0, width: w, height: h };
        expect(box.left).toBeGreaterThanOrEqual(-tol);
        expect(box.top).toBeGreaterThanOrEqual(-tol);
        expect(box.left + box.width).toBeLessThanOrEqual(fillBox.width + tol);
        expect(box.top + box.height).toBeLessThanOrEqual(fillBox.height + tol);
        // Centred to within one device pixel.
        expect(Math.abs(box.left + box.width / 2 - w / 2)).toBeLessThanOrEqual(1 / dpr + tol);
        expect(Math.abs(box.top + box.height / 2 - h / 2)).toBeLessThanOrEqual(1 / dpr + tol);
        // The scaled glyph-row-and-Message box, with border and padding on every side.
        expect(content.width).toBe(bitmap.width * scale);
        expect(content.height).toBe(bitmap.height * scale);
        const clear = border + padding - tol;
        expect(content.left - box.left).toBeGreaterThanOrEqual(clear);
        expect(content.top - box.top).toBeGreaterThanOrEqual(clear);
        expect(box.left + box.width - content.left - content.width).toBeGreaterThanOrEqual(clear);
        expect(box.top + box.height - content.top - content.height).toBeGreaterThanOrEqual(clear);
        for (const part of [glyph, text]) {
          expect(part.left).toBeGreaterThanOrEqual(content.left - tol);
          expect(part.top).toBeGreaterThanOrEqual(content.top - tol);
          expect(part.left + part.width).toBeLessThanOrEqual(content.left + content.width + tol);
          expect(part.top + part.height).toBeLessThanOrEqual(content.top + content.height + tol);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
