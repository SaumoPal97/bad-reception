import { describe, expect, it } from 'vitest';
import { GLYPHS } from '../../src/content/shared/bitmap-font';
import { toHsl } from '../../src/content/shared/colour';
import { PAGE_PALETTE } from '../../src/demo/palette';
import {
  BROADCAST_LOOP_MS,
  BROADCAST_SIZE,
  CALM_SCENE_MS,
  CAPTION,
  sceneAt,
  type SceneElement,
} from '../../src/demo/scene';
import type { Shape } from '../../src/demo/shapes';

/** A box in Broadcast pixels. */
interface Box {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The box round a list of shapes (the ghost has no text, so text is skipped). */
function bounds(shapes: readonly Shape[]): Box {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  const add = (x0: number, x1: number, y0: number, y1: number): void => {
    left = Math.min(left, x0);
    right = Math.max(right, x1);
    top = Math.min(top, y0);
    bottom = Math.max(bottom, y1);
  };
  for (const s of shapes) {
    if (s.kind === 'rect') add(s.x, s.x + s.w, s.y, s.y + s.h);
    else if (s.kind === 'ellipse') add(s.cx - s.rx, s.cx + s.rx, s.cy - s.ry, s.cy + s.ry);
    else if (s.kind === 'polygon') {
      for (const [x, y] of s.points) add(x, x, y, y);
    }
  }
  return { left, right, top, bottom };
}

function byName(scene: readonly SceneElement[], name: SceneElement['name']): SceneElement {
  const found = scene.find((e) => e.name === name);
  if (found === undefined) throw new Error(`no ${name} element`);
  return found;
}

function hueGap(a: number, b: number): number {
  const d = Math.abs(a - b);
  return Math.min(d, 360 - d);
}

describe('BROADCAST_SIZE', () => {
  it('is a 640 × 480 canvas', () => {
    expect(BROADCAST_SIZE).toEqual({ width: 640, height: 480 });
    expect(BROADCAST_LOOP_MS).toBe(24_000);
  });
});

describe('sceneAt', () => {
  it('holds a sky, a moon, at least two clouds, a ghost and a caption, back to front', () => {
    const names = sceneAt(0).map((e) => e.name);
    expect(names).toEqual([
      'sky',
      'stars',
      'moon',
      'hills',
      'cloud-a',
      'cloud-b',
      'cloud-c',
      'ghost',
      'caption',
    ]);
    expect(names.filter((n) => n.startsWith('cloud-')).length).toBeGreaterThanOrEqual(2);
  });

  it('draws the caption lines and every caption character has a glyph', () => {
    for (const line of [CAPTION.channel, CAPTION.programme]) {
      for (const char of line) expect(GLYPHS.has(char), char).toBe(true);
    }
    const texts = byName(sceneAt(0), 'caption').shapes.flatMap((s) =>
      s.kind === 'text' ? [s.text] : [],
    );
    expect(texts).toEqual([CAPTION.channel, CAPTION.programme]);
  });

  it('uses at least four saturated colours whose hues differ pairwise by 30° or more', () => {
    const names = new Set(sceneAt(0).flatMap((e) => e.shapes.map((s) => s.colour)));
    const hues = [...names]
      .map((n) => toHsl(PAGE_PALETTE[n]))
      .filter((c) => c.s > 0.25)
      .map((c) => c.h);
    // Every set of four hues, as index quadruples a < b < c < d.
    const quads: number[][] = [];
    const n = hues.length;
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        for (let c = b + 1; c < n; c++) {
          for (let d = c + 1; d < n; d++) quads.push([a, b, c, d]);
        }
      }
    }
    const spread = quads.some((quad) => {
      const four = quad.map((i) => hues[i] ?? 0);
      return four.every((h, i) => four.every((k, j) => i === j || hueGap(h, k) >= 30));
    });
    expect(spread).toBe(true);
  });

  it('places the ghost fully inside the picture at CALM_SCENE_MS', () => {
    const box = bounds(byName(sceneAt(CALM_SCENE_MS), 'ghost').shapes);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(BROADCAST_SIZE.width);
    expect(box.bottom).toBeLessThanOrEqual(BROADCAST_SIZE.height);
  });

  it('keeps the ghost within 6% of the picture', () => {
    const box = bounds(byName(sceneAt(CALM_SCENE_MS), 'ghost').shapes);
    const area = (box.right - box.left) * (box.bottom - box.top);
    expect(area).toBeLessThanOrEqual(0.06 * BROADCAST_SIZE.width * BROADCAST_SIZE.height);
  });

  it('counts NaN and infinities as 0 and repeats after one loop', () => {
    expect(sceneAt(Number.NaN)).toEqual(sceneAt(0));
    expect(sceneAt(Number.POSITIVE_INFINITY)).toEqual(sceneAt(0));
    expect(sceneAt(-5)).toEqual(sceneAt(BROADCAST_LOOP_MS - 5));
    expect(sceneAt(1234)).toEqual(sceneAt(1234 + BROADCAST_LOOP_MS));
  });
});
