import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { indicatorPlacement } from '../../../src/content/phone/indicator';
import { confineIndicator, phoneFeedArea } from '../../../src/content/phone/renderer';
import { INDICATOR_HEIGHT, INDICATOR_WIDTH, type Box } from '../../../src/content/shared/layout';
import { PROPERTY_RUNS } from '../arbitraries';

const viewportArb: fc.Arbitrary<Box> = fc.record({
  left: fc.constant(0),
  top: fc.constant(0),
  width: fc.integer({ min: 200, max: 2000 }),
  height: fc.integer({ min: 200, max: 1400 }),
});

/** A screen box anywhere around the viewport: in it, cut by an edge, or wholly outside. */
const feedArb: fc.Arbitrary<Box> = fc.record({
  left: fc.double({ min: -1000, max: 2000, noNaN: true }),
  top: fc.double({ min: -3000, max: 3000, noNaN: true }),
  width: fc.double({ min: 0, max: 1200, noNaN: true }),
  height: fc.double({ min: 0, max: 1200, noNaN: true }),
});

const originArb = fc.record({
  left: fc.integer({ min: -50, max: 50 }),
  top: fc.integer({ min: -50, max: 50 }),
});

const EPS = 1e-6;

function inside(box: Box, area: Box): boolean {
  return (
    box.left >= area.left - EPS &&
    box.top >= area.top - EPS &&
    box.left + box.width <= area.left + area.width + EPS &&
    box.top + box.height <= area.top + area.height + EPS
  );
}

describe('Feature: try-it-page, task 26.2: the phone indicator stays inside its screen', () => {
  it('is hidden or wholly inside the visible feed area, raised or not', () => {
    fc.assert(
      fc.property(
        viewportArb,
        feedArb,
        originArb,
        fc.constantFrom(1, 1.5, 2, 3),
        (viewport, feed, origin, dpr) => {
          const area = phoneFeedArea(feed, viewport, [], dpr);
          const placed = confineIndicator(
            indicatorPlacement(area, [], viewport, origin, dpr),
            true,
            area,
            origin,
          );
          if (placed === null) return;
          expect(area).not.toBeNull();
          if (area === null) return;
          const box: Box = {
            left: placed.left + origin.left,
            top: placed.top + origin.top,
            width: INDICATOR_WIDTH,
            height: INDICATOR_HEIGHT,
          };
          expect(inside(box, area)).toBe(true);
          expect(inside({ ...box, top: box.top - placed.lift }, area)).toBe(true);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('is shown whenever the feed area has room for it at its top right', () => {
    fc.assert(
      fc.property(viewportArb, feedArb, (viewport, feed) => {
        const area = phoneFeedArea(feed, viewport, [], 1);
        if (area === null) return;
        if (area.width < INDICATOR_WIDTH + 16 || area.height < INDICATOR_HEIGHT + 16) return;
        const origin = { left: 0, top: 0 };
        const placed = confineIndicator(
          indicatorPlacement(area, [], viewport, origin, 1),
          true,
          area,
          origin,
        );
        expect(placed).not.toBeNull();
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
