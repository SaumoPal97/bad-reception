import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { relativeLuminance, type Rgb } from '../../src/content/shared/colour';
import { PAGE_COLOURS, PAGE_PALETTE } from '../../src/demo/palette';
import { BROADCAST_LOOP_MS, BROADCAST_SIZE, sceneAt, type SceneElement } from '../../src/demo/scene';
import type { Shape } from '../../src/demo/shapes';
import { PROPERTY_RUNS } from './arbitraries';

const L = BROADCAST_LOOP_MS;
const MAX_SAFE = Number.MAX_SAFE_INTEGER;

/** The spacing, in ms, of the ghost samples taken across one loop window. */
const SAMPLE_STEP_MS = 100;

/** The left and right edges of a list of shapes (the ghost has no text). */
function horizontalBounds(shapes: readonly Shape[]): { left: number; right: number } {
  let left = Infinity;
  let right = -Infinity;
  const add = (x0: number, x1: number): void => {
    left = Math.min(left, x0);
    right = Math.max(right, x1);
  };
  for (const s of shapes) {
    if (s.kind === 'rect') add(s.x, s.x + s.w);
    else if (s.kind === 'ellipse') add(s.cx - s.rx, s.cx + s.rx);
    else if (s.kind === 'polygon') {
      for (const [x] of s.points) add(x, x);
    }
  }
  return { left, right };
}

function ghostOf(scene: readonly SceneElement[]): SceneElement {
  const found = scene.find((e) => e.name === 'ghost');
  if (found === undefined) throw new Error('no ghost element');
  return found;
}

function sameRgb(a: Rgb, b: Rgb): boolean {
  return a.r === b.r && a.g === b.g && a.b === b.b;
}

/** Any number: any double (NaN, ±Infinity, -0 included), safe integers and edge values. */
const anyTimeArb: fc.Arbitrary<number> = fc.oneof(
  fc.double(),
  fc.integer({ min: -MAX_SAFE, max: MAX_SAFE }),
  fc.double({ min: -1e7, max: 1e7, noNaN: true }),
  fc.constantFrom(
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
    -0,
    Number.MAX_VALUE,
    -Number.MAX_VALUE,
    Number.MIN_VALUE,
    MAX_SAFE,
    -MAX_SAFE,
  ),
);

/** A whole number t with |t| + L <= MAX_SAFE_INTEGER: small, large, negative and edges. */
const wholeTimeArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: -10 * L, max: 10 * L }),
  fc.integer({ min: -(MAX_SAFE - L), max: MAX_SAFE - L }),
  fc.constantFrom(0, -1, 1, L - 1, -L, MAX_SAFE - L, -(MAX_SAFE - L)),
);

describe('Property 12: The Broadcast is a pure, seamless loop with a crossing ghost', () => {
  // Feature: try-it-page, Property 12: The Broadcast is a pure, seamless loop with a crossing ghost
  // **Validates: Requirements 10.2**
  it('sceneAt never throws, uses only Page_Palette colours and repeats exactly', () => {
    fc.assert(
      fc.property(anyTimeArb, (t) => {
        // A throw here fails the property.
        const scene = sceneAt(t);
        expect(scene.length).toBeGreaterThan(0);
        for (const element of scene) {
          expect(PAGE_COLOURS.some((c) => sameRgb(c, element.colour)), element.name).toBe(true);
          for (const shape of element.shapes) {
            expect(Object.hasOwn(PAGE_PALETTE, shape.colour), shape.colour).toBe(true);
          }
        }
        expect(sceneAt(t)).toEqual(scene);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 12: The Broadcast is a pure, seamless loop with a crossing ghost
  // **Validates: Requirements 10.3**
  it('sceneAt(t) deep-equals sceneAt(t + BROADCAST_LOOP_MS) for whole-number t', () => {
    fc.assert(
      fc.property(wholeTimeArb, (t) => {
        expect(Math.abs(t) + L).toBeLessThanOrEqual(MAX_SAFE);
        expect(sceneAt(t + L)).toEqual(sceneAt(t));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 12: The Broadcast is a pure, seamless loop with a crossing ghost
  // **Validates: Requirements 10.4**
  it('in every loop window the ghost is wholly left of the picture, then wholly right', () => {
    expect(Number.isInteger(L)).toBe(true);
    expect(L).toBeGreaterThanOrEqual(10_000);
    expect(L).toBeLessThanOrEqual(60_000);
    fc.assert(
      fc.property(wholeTimeArb, (s) => {
        // Sample [s, s + L) every SAMPLE_STEP_MS. The ghost is wholly left for 743 ms and
        // wholly right for 742 ms of each 12 000 ms crossing, so no run falls between samples.
        let leftAt: number | null = null;
        let rightAt: number | null = null;
        for (let k = 0; k * SAMPLE_STEP_MS < L; k++) {
          const t = s + k * SAMPLE_STEP_MS;
          const box = horizontalBounds(ghostOf(sceneAt(t)).shapes);
          if (leftAt === null) {
            if (box.right <= 0) leftAt = t;
          } else if (box.left >= BROADCAST_SIZE.width) {
            rightAt = t;
            break;
          }
        }
        const span = `[${String(s)}, ${String(s + L)})`;
        expect(leftAt, `ghost never wholly left in ${span}`).not.toBeNull();
        expect(rightAt, `ghost never wholly right after ${String(leftAt)} in ${span}`).not.toBeNull();
        expect(rightAt ?? Infinity).toBeLessThan(s + L);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

/** The gap, in ms, between two frames compared for flashing (3 flashes a second). */
const FLASH_GAP_MS = 333;

/** The largest allowed change in composite Relative_Luminance between two such frames. */
const MAX_LUMINANCE_STEP = 0.1;

/** The largest share of the 640 × 480 picture the ghost may cover. */
const MAX_GHOST_SHARE = 0.06;

/** The Relative_Luminance of `colour` composited over `sky` at `alpha` (sRGB "over"). */
function compositeLuminance(colour: Rgb, alpha: number, sky: Rgb): number {
  const mix = (top: number, bottom: number): number => bottom + alpha * (top - bottom);
  return relativeLuminance({
    r: mix(colour.r, sky.r),
    g: mix(colour.g, sky.g),
    b: mix(colour.b, sky.b),
  });
}

/** The bounding box of a list of shapes (text is not used by the ghost and is skipped). */
function boundingBox(shapes: readonly Shape[]): { w: number; h: number } {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  const add = (x0: number, y0: number, x1: number, y1: number): void => {
    left = Math.min(left, x0);
    right = Math.max(right, x1);
    top = Math.min(top, y0);
    bottom = Math.max(bottom, y1);
  };
  for (const s of shapes) {
    if (s.kind === 'rect') add(s.x, s.y, s.x + s.w, s.y + s.h);
    else if (s.kind === 'ellipse') add(s.cx - s.rx, s.cy - s.ry, s.cx + s.rx, s.cy + s.ry);
    else if (s.kind === 'polygon') {
      for (const [x, y] of s.points) add(x, y, x, y);
    }
  }
  return { w: right - left, h: bottom - top };
}

/**
 * Whole-number times: the general mix, plus times whose second frame (t + 333) crosses
 * the loop wrap, phases L − 333 .. L − 1 in some loop.
 */
const flashTimeArb: fc.Arbitrary<number> = fc.oneof(
  wholeTimeArb,
  fc
    .tuple(fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: L - FLASH_GAP_MS, max: L - 1 }))
    .map(([loop, phase]) => loop * L + phase),
);

describe('Property 13: The Broadcast never flashes', () => {
  // Feature: try-it-page, Property 13: The Broadcast never flashes
  // **Validates: Requirements 10.7, 18.2**
  it('no element or shape changes composite luminance by more than 0.1 in 333 ms', () => {
    fc.assert(
      fc.property(flashTimeArb, (t) => {
        const now = sceneAt(t);
        const later = sceneAt(t + FLASH_GAP_MS);
        // Elements are matched by name; the list and its order are the same in every frame.
        expect(later.map((e) => e.name)).toEqual(now.map((e) => e.name));
        const sky = now.find((e) => e.name === 'sky')?.colour;
        expect(sky).toBeDefined();
        if (sky === undefined) return;
        for (const a of now) {
          const b = later.find((e) => e.name === a.name);
          expect(b, a.name).toBeDefined();
          if (b === undefined) continue;
          const step =
            compositeLuminance(b.colour, b.alpha, sky) - compositeLuminance(a.colour, a.alpha, sky);
          expect(Math.abs(step), a.name).toBeLessThanOrEqual(MAX_LUMINANCE_STEP);
          // Every shape against its counterpart (same index, same colour), each over the sky.
          expect(b.shapes.length, a.name).toBe(a.shapes.length);
          a.shapes.forEach((sa, i) => {
            const sb = b.shapes[i];
            expect(sb?.colour, `${a.name}[${String(i)}]`).toBe(sa.colour);
            if (sb === undefined) return;
            const shapeStep =
              compositeLuminance(PAGE_PALETTE[sb.colour], sb.alpha, sky) -
              compositeLuminance(PAGE_PALETTE[sa.colour], sa.alpha, sky);
            expect(Math.abs(shapeStep), `${a.name}[${String(i)}]`).toBeLessThanOrEqual(
              MAX_LUMINANCE_STEP,
            );
          });
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 13: The Broadcast never flashes
  // **Validates: Requirements 10.7, 18.2**
  it('the ghost covers at most 6% of the picture at every sampled time', () => {
    const limit = MAX_GHOST_SHARE * BROADCAST_SIZE.width * BROADCAST_SIZE.height;
    fc.assert(
      fc.property(flashTimeArb, (t) => {
        for (const time of [t, t + FLASH_GAP_MS]) {
          const box = boundingBox(ghostOf(sceneAt(time)).shapes);
          expect(box.w * box.h).toBeLessThanOrEqual(limit);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
