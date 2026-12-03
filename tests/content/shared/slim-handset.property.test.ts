import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  HANDSET_SCREEN_LIMITS,
  HANDSET_SLIM,
  handsetFrame,
  phoneFrame,
  type ScreenLimits,
  type Size,
} from '../../../src/content/shared/frame-layout';
import type { Box } from '../../../src/content/shared/layout';
import { PROPERTY_RUNS } from '../arbitraries';

const EPS = 1e-6;

/** Phone-window widths: 320 to 600 px, whole and fractional, with the ends drawn often. */
const slimWidthArb = fc.oneof(
  fc.constantFrom(320, 360, 390, 412, 430, 599.5, 600),
  fc.integer({ min: 320, max: 600 }),
  fc.double({ min: 320, max: 600, noNaN: true }),
);

/** Any height: 1 px to 1e4 px, whole and fractional, plus broken values. */
const heightArb = fc.oneof(
  fc.integer({ min: 1, max: 2000 }),
  fc.double({ min: 1, max: 10_000, noNaN: true }),
  fc.constantFrom(0, -5, 0.5, Number.NaN, Number.POSITIVE_INFINITY),
);

const offsetArb = fc.oneof(fc.constant(0), fc.integer({ min: -2000, max: 2000 }));

const columnArb: fc.Arbitrary<Box | null> = fc.oneof(
  fc.constant(null),
  fc.record({
    left: fc.integer({ min: -400, max: 2000 }),
    top: fc.constant(0),
    width: fc.integer({ min: 1, max: 900 }),
    height: fc.constant(700),
  }),
);

const limitsArb: fc.Arbitrary<ScreenLimits> = fc.constantFrom(
  HANDSET_SCREEN_LIMITS.instagram,
  HANDSET_SCREEN_LIMITS.x,
);

const badgeArb: fc.Arbitrary<Size> = fc.oneof(
  fc.constant({ width: 83, height: 13 }),
  fc.record({ width: fc.integer({ min: 0, max: 300 }), height: fc.integer({ min: 0, max: 40 }) }),
);

const area = (b: Box): number => b.width * b.height;

function overlaps(a: Box, b: Box): boolean {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return w > EPS && h > EPS;
}

function inside(inner: Box, outer: Box): boolean {
  const tol = EPS * Math.max(1, Math.abs(outer.left) + outer.width, Math.abs(outer.top) + outer.height);
  return (
    inner.left >= outer.left - tol &&
    inner.top >= outer.top - tol &&
    inner.left + inner.width <= outer.left + outer.width + tol &&
    inner.top + inner.height <= outer.top + outer.height + tol
  );
}

function noOverlap(boxes: readonly Box[]): boolean {
  return boxes.every((a, i) => boxes.slice(i + 1).every((b) => !overlaps(a, b)));
}

describe('Feature: device-frame, Property 11: The Slim_Handset leaves the bottom of the page to the site', () => {
  it('fills a 320 to 600 px window, ends the Screen at the chin and keeps the parts on top', () => {
    fc.assert(
      fc.property(
        slimWidthArb,
        heightArb,
        offsetArb,
        offsetArb,
        columnArb,
        limitsArb,
        badgeArb,
        (width, height, left, top, column, limits, badge) => {
          const f = phoneFrame({ left, top, width, height }, column, limits, badge);
          const v = f.viewport;
          const strips = [f.top, f.right, f.bottom, f.left];

          expect(f.deck).toBe('slim');
          expect(f.body).toEqual(v);
          expect(f.backdrop).toEqual([]);

          // The Screen: positive area, inside the window, ending exactly at the chin.
          expect(f.screen.width).toBeGreaterThan(0);
          expect(f.screen.height).toBeGreaterThan(0);
          expect(inside(f.screen, v)).toBe(true);
          expect(f.bottom.height).toBeLessThanOrEqual(HANDSET_SLIM.chin);
          const screenBottom = f.screen.top + f.screen.height;
          expect(Math.abs(v.top + v.height - f.bottom.height - screenBottom)).toBeLessThanOrEqual(
            EPS * Math.max(1, Math.abs(v.top) + v.height),
          );
          expect(f.screen.height).toBeGreaterThanOrEqual(0.5 * v.height - EPS);

          // No strip overlaps the Screen, and together they tile the window.
          for (const strip of strips) expect(overlaps(strip, f.screen)).toBe(false);
          expect(noOverlap(strips.filter((s) => area(s) > 0))).toBe(true);
          const total = strips.reduce((sum, s) => sum + area(s), area(f.screen));
          expect(Math.abs(total - area(v))).toBeLessThanOrEqual(EPS * Math.max(1, area(v)));

          // The parts: no keys, no overlap, and on the top strip at full size.
          const p = f.parts;
          expect(p.softKeys).toEqual([]);
          expect(p.keys).toEqual([]);
          expect(p.dpad).toBeNull();
          const drawn = [p.lcd, p.control, p.badge, p.earpiece].filter(
            (b): b is Box => b !== null,
          );
          expect(noOverlap(drawn)).toBe(true);
          if (f.top.height === HANDSET_SLIM.top) {
            for (const part of drawn) expect(inside(part, f.top)).toBe(true);
          }
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('is the wide Handset for any window wider than 600 px', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ min: 601, max: 4000 }), fc.double({ min: 600.001, max: 1e5, noNaN: true })),
        heightArb,
        columnArb,
        limitsArb,
        badgeArb,
        (width, height, column, limits, badge) => {
          const viewport = { left: 0, top: 0, width, height };
          const f = phoneFrame(viewport, column, limits, badge);
          expect(f).toEqual(handsetFrame(viewport, column, limits, badge));
          expect(f.deck).not.toBe('slim');
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
