import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FRAME_STRIPS,
  MIN_FULL_FRAME,
  MIN_SCREEN_SHARE_EDGE,
  MIN_SCREEN_SHARE_FULL,
  frameLayout,
  type DeviceKind,
} from '../../../src/content/shared/frame-layout';
import type { Box } from '../../../src/content/shared/layout';
import { PROPERTY_RUNS } from '../arbitraries';

const EPS = 1e-6;

const kindArb: fc.Arbitrary<DeviceKind> = fc.constantFrom('tv', 'phone');

/** Sizes from 1 px to 1e5 px, whole and fractional, plus broken values. */
const sizeArb = fc.oneof(
  fc.integer({ min: 1, max: 100_000 }),
  fc.double({ min: 1, max: 100_000, noNaN: true }),
  fc.integer({ min: 1, max: 200 }),
  fc.constantFrom(0, -5, 0.5, Number.NaN, Number.POSITIVE_INFINITY, -0),
);

const offsetArb = fc.oneof(
  fc.constant(0),
  fc.integer({ min: -2000, max: 2000 }),
  fc.constantFrom(-0, Number.NaN),
);

const viewportArb: fc.Arbitrary<Box> = fc.record({
  left: offsetArb,
  top: offsetArb,
  width: sizeArb,
  height: sizeArb,
});

function overlaps(a: Box, b: Box): boolean {
  const w = Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left);
  const h = Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top);
  return w > EPS && h > EPS;
}

function inside(inner: Box, outer: Box): boolean {
  return (
    inner.left >= outer.left - EPS &&
    inner.top >= outer.top - EPS &&
    inner.left + inner.width <= outer.left + outer.width + EPS &&
    inner.top + inner.height <= outer.top + outer.height + EPS
  );
}

function clean(box: Box): boolean {
  return [box.left, box.top, box.width, box.height].every(
    (v) => Number.isFinite(v) && !Object.is(v, -0) && v >= -1e300,
  );
}

describe('Feature: device-frame, Property 1: The Screen fits the window', () => {
  it('keeps the Screen inside the viewport, clear of the strips, at a guaranteed share', () => {
    fc.assert(
      fc.property(kindArb, viewportArb, (kind, viewport) => {
        const layout = frameLayout(kind, viewport);
        const v = layout.viewport;
        const { screen } = layout;
        const strips = [layout.top, layout.right, layout.bottom, layout.left];

        expect(v.width).toBeGreaterThanOrEqual(1);
        expect(v.height).toBeGreaterThanOrEqual(1);
        expect(screen.width).toBeGreaterThan(0);
        expect(screen.height).toBeGreaterThan(0);
        expect(inside(screen, v)).toBe(true);
        for (const box of [screen, ...strips]) {
          expect(clean(box)).toBe(true);
          expect(box.width).toBeGreaterThanOrEqual(0);
          expect(box.height).toBeGreaterThanOrEqual(0);
          expect(inside(box, v)).toBe(true);
        }
        for (const strip of strips) expect(overlaps(strip, screen)).toBe(false);
        for (let i = 0; i < strips.length; i += 1) {
          for (let j = i + 1; j < strips.length; j += 1) {
            const a = strips[i];
            const b = strips[j];
            if (a !== undefined && b !== undefined) expect(overlaps(a, b)).toBe(false);
          }
        }
        const area = (b: Box): number => b.width * b.height;
        const total = area(screen) + strips.reduce((sum, s) => sum + area(s), 0);
        expect(Math.abs(total - area(v))).toBeLessThanOrEqual(EPS * Math.max(1, area(v)));

        expect(screen.width).toBeGreaterThanOrEqual(MIN_SCREEN_SHARE_EDGE * v.width - EPS);
        expect(screen.height).toBeGreaterThanOrEqual(MIN_SCREEN_SHARE_EDGE * v.height - EPS);

        if (v.width >= MIN_FULL_FRAME.width && v.height >= MIN_FULL_FRAME.height) {
          const full = FRAME_STRIPS[kind];
          expect(layout.scale).toBe(1);
          expect(layout.top.height).toBe(full.top);
          expect(layout.bottom.height).toBe(full.bottom);
          expect(layout.left.width).toBe(full.left);
          expect(layout.right.width).toBe(full.right);
          expect(area(screen)).toBeGreaterThanOrEqual(MIN_SCREEN_SHARE_FULL * area(v));
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
