import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  HANDSET_BODY,
  HANDSET_MIN_KEYPAD_SCREEN,
  HANDSET_SCREEN_LIMITS,
  handsetFrame,
  type ScreenLimits,
  type Size,
} from '../../../src/content/shared/frame-layout';
import type { Box } from '../../../src/content/shared/layout';
import { PROPERTY_RUNS } from '../arbitraries';

const EPS = 1e-6;

/** Sizes from 1 px to 1e5 px, whole and fractional, plus broken values. */
const sizeArb = fc.oneof(
  fc.integer({ min: 1, max: 100_000 }),
  fc.double({ min: 1, max: 100_000, noNaN: true }),
  fc.integer({ min: 1, max: 1600 }),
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

/** Whole-pixel windows of everyday sizes, so the interesting cases come up often. */
const everydayArb: fc.Arbitrary<Box> = fc.record({
  left: fc.constant(0),
  top: fc.constant(0),
  width: fc.integer({ min: 1, max: 3000 }),
  height: fc.integer({ min: 1, max: 1600 }),
});

const anyViewportArb = fc.oneof(viewportArb, everydayArb);

const usableColumnArb: fc.Arbitrary<Box> = fc.record({
  left: fc.oneof(
    fc.integer({ min: -800, max: 3200 }),
    fc.double({ min: -800, max: 3200, noNaN: true }),
  ),
  top: fc.integer({ min: -2000, max: 2000 }),
  width: fc.oneof(
    fc.integer({ min: 1, max: 1600 }),
    fc.double({ min: 0.01, max: 1600, noNaN: true }),
  ),
  height: fc.integer({ min: 0, max: 3000 }),
});

const brokenColumnArb: fc.Arbitrary<Box> = fc.record({
  left: fc.constantFrom(0, Number.NaN, Number.POSITIVE_INFINITY, 300),
  top: fc.constant(0),
  width: fc.constantFrom(0, -10, Number.NaN, Number.POSITIVE_INFINITY),
  height: fc.constant(100),
});

const columnArb: fc.Arbitrary<Box | null> = fc.oneof(
  fc.constant(null),
  usableColumnArb,
  brokenColumnArb,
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

function clean(b: Box): boolean {
  return [b.left, b.top, b.width, b.height].every((v) => Number.isFinite(v) && !Object.is(v, -0));
}

function noOverlap(boxes: readonly Box[]): boolean {
  return boxes.every((a, i) => boxes.slice(i + 1).every((b) => !overlaps(a, b)));
}

/** True when the pieces tile `whole`: inside it, not overlapping, and of equal total area. */
function tiles(pieces: readonly Box[], whole: Box): boolean {
  const total = pieces.reduce((sum, p) => sum + area(p), 0);
  return (
    pieces.every((p) => inside(p, whole)) &&
    noOverlap(pieces) &&
    Math.abs(total - area(whole)) <= EPS * Math.max(1, area(whole))
  );
}

/** The column the layout uses, or null, as `handsetFrame` documents it. */
function usable(column: Box | null): Box | null {
  if (column === null) return null;
  if (!Number.isFinite(column.left) || !Number.isFinite(column.width) || !(column.width > 0)) {
    return null;
  }
  return column;
}

/** The documented Screen width and whether the body fits across the (sanitised) viewport. */
function expectedFit(v: Box, column: Box | null, limits: ScreenLimits): boolean {
  const col = usable(column);
  const raw = col === null ? 420 : Math.round(col.width);
  const want = Math.min(limits.max, Math.max(limits.min, raw));
  return want + 2 * HANDSET_BODY.side <= v.width;
}

describe('Feature: device-frame, Property 6: The Handset fits the window and covers it with the Backdrop', () => {
  it('keeps the Screen in the body and the body in the window, tiled with the Backdrop', () => {
    fc.assert(
      fc.property(anyViewportArb, columnArb, limitsArb, badgeArb, (viewport, column, limits, badge) => {
        const f = handsetFrame(viewport, column, limits, badge);
        const v = f.viewport;
        const strips = [f.top, f.right, f.bottom, f.left];

        for (const b of [f.body, f.screen, ...strips, ...f.backdrop]) expect(clean(b)).toBe(true);
        expect(f.screen.width).toBeGreaterThan(0);
        expect(f.screen.height).toBeGreaterThan(0);
        expect(f.body.width).toBeGreaterThan(0);
        expect(f.body.height).toBeGreaterThan(0);
        expect(inside(f.screen, f.body)).toBe(true);
        expect(inside(f.body, v)).toBe(true);

        // The strips and the Screen tile the body; the Backdrop and the body tile the window.
        expect(tiles([f.screen, ...strips.filter((s) => area(s) > 0)], f.body)).toBe(true);
        for (const piece of f.backdrop) expect(area(piece)).toBeGreaterThan(0);
        expect(tiles([f.body, ...f.backdrop], v)).toBe(true);

        // The Screen keeps half the window's height.
        expect(f.screen.height).toBeGreaterThanOrEqual(0.5 * v.height - EPS);

        // Width limits whenever the window allows.
        if (v.width >= limits.min + 2 * HANDSET_BODY.side) {
          expect(f.screen.width).toBeGreaterThanOrEqual(limits.min - EPS);
          expect(f.screen.width).toBeLessThanOrEqual(limits.max + EPS);
        }

        // The full deck only with 320 px of Screen, and always when it leaves that much.
        const margin = expectedFit(v, column, limits) ? HANDSET_BODY.margin : 0;
        const room = v.height - 2 * margin - HANDSET_BODY.top - HANDSET_BODY.keypadDeck;
        expect(f.deck).toBe(room >= HANDSET_MIN_KEYPAD_SCREEN ? 'keypad' : 'strip');
        if (f.deck === 'keypad') {
          expect(f.screen.height).toBeGreaterThanOrEqual(HANDSET_MIN_KEYPAD_SCREEN - EPS);
        }
        const stripRoom = v.height - 2 * margin - HANDSET_BODY.top - HANDSET_BODY.stripDeck;
        if (stripRoom >= HANDSET_MIN_KEYPAD_SCREEN) {
          expect(f.screen.height).toBeGreaterThanOrEqual(HANDSET_MIN_KEYPAD_SCREEN - EPS);
        }

        // No two parts overlap, and nothing but the LCD window and the control leaves its strip.
        const p = f.parts;
        const topParts = [p.badge, p.earpiece].filter((b): b is Box => b !== null);
        const deckParts = [...p.softKeys, ...p.keys];
        if (p.dpad !== null) deckParts.push(p.dpad);
        expect(noOverlap([p.lcd, ...topParts])).toBe(true);
        expect(noOverlap([p.control, ...deckParts])).toBe(true);
        for (const part of topParts) expect(inside(part, f.top)).toBe(true);
        for (const part of deckParts) expect(inside(part, f.bottom)).toBe(true);
        expect([0, 12]).toContain(p.keys.length);
        expect([0, 2]).toContain(p.softKeys.length);
        expect(p.softKeys.length === 2).toBe(p.dpad !== null);

        const fullSize = f.scale === 1 && f.top.height === HANDSET_BODY.top;
        if (fullSize && v.width >= 48) {
          expect(inside(p.lcd, f.top)).toBe(true);
          expect(inside(p.control, f.bottom)).toBe(true);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

describe('Feature: device-frame, Property 7: The Screen is centred on the column', () => {
  it('centres the Screen on the column, or on the nearest place that keeps the body in', () => {
    fc.assert(
      fc.property(anyViewportArb, columnArb, limitsArb, (viewport, column, limits) => {
        const f = handsetFrame(viewport, column, limits, { width: 83, height: 13 });
        const v = f.viewport;
        const col = usable(column);
        const screenCentre = f.screen.left + f.screen.width / 2;
        const tol = 0.5 + EPS * Math.max(1, Math.abs(v.left) + v.width);
        const fits = expectedFit(v, column, limits);

        if (!fits) {
          // The body takes the whole window.
          expect(f.body.left).toBe(v.left);
          expect(f.body.width).toBe(v.width);
          expect(f.backdrop).toEqual([]);
          return;
        }
        if (col === null) {
          expect(Math.abs(screenCentre - (v.left + v.width / 2))).toBeLessThanOrEqual(tol);
          return;
        }
        const centre = col.left + col.width / 2;
        const raw = centre - f.body.width / 2;
        const lo = v.left;
        const hi = v.left + v.width - f.body.width;
        if (raw >= lo && raw <= hi) {
          expect(Math.abs(screenCentre - centre)).toBeLessThanOrEqual(tol);
        } else {
          const nearest = Math.min(hi, Math.max(lo, raw));
          expect(Math.abs(f.body.left - nearest)).toBeLessThanOrEqual(tol);
        }
        // The Screen is always centred in the body.
        expect(Math.abs(screenCentre - (f.body.left + f.body.width / 2))).toBeLessThanOrEqual(
          EPS * Math.max(1, Math.abs(f.body.left) + f.body.width),
        );
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
