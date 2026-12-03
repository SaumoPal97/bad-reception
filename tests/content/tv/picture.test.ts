import { describe, expect, it } from 'vitest';
import {
  PICTURE_MAX_WIDTH,
  pictureCanvasSize,
  shiftPlan,
  type DrawRect,
  type ShiftPlan,
} from '../../../src/content/tv/picture';

/** The plan's draws, in order. */
function draws(plan: ShiftPlan): DrawRect[] {
  return [plan.shifted, plan.strip].filter((r): r is DrawRect => r !== null);
}

/** Every source and destination rectangle of the plan lies inside `0, 0, w, h`. */
function expectInside(plan: ShiftPlan, w: number, h: number): void {
  for (const r of draws(plan)) {
    expect(r.sx).toBeGreaterThanOrEqual(0);
    expect(r.sy).toBeGreaterThanOrEqual(0);
    expect(r.sx + r.sw).toBeLessThanOrEqual(w);
    expect(r.sy + r.sh).toBeLessThanOrEqual(h);
    expect(r.dx).toBeGreaterThanOrEqual(0);
    expect(r.dy).toBeGreaterThanOrEqual(0);
    expect(r.dx + r.dw).toBeLessThanOrEqual(w);
    expect(r.dy + r.dh).toBeLessThanOrEqual(h);
  }
}

/** The destinations, by left edge, run from 0 to `w` with no gap, on the band's rows. */
function expectCovers(plan: ShiftPlan, w: number, y0: number, bh: number): void {
  const rects = draws(plan).sort((a, b) => a.dx - b.dx);
  let x = 0;
  for (const r of rects) {
    expect(r.dx).toBeCloseTo(x, 10);
    expect(r.dy).toBe(y0);
    expect(r.dh).toBe(bh);
    x = r.dx + r.dw;
  }
  expect(x).toBeCloseTo(w, 10);
}

describe('shiftPlan', () => {
  it('shifts the chroma red copy right and fills the left strip from its first column', () => {
    const plan = shiftPlan(2.5, 640, 360);
    expect(plan.shifted).toEqual({
      sx: 0,
      sy: 0,
      sw: 637.5,
      sh: 360,
      dx: 2.5,
      dy: 0,
      dw: 637.5,
      dh: 360,
    });
    expect(plan.strip).toEqual({ sx: 0, sy: 0, sw: 1, sh: 360, dx: 0, dy: 0, dw: 2.5, dh: 360 });
    expectInside(plan, 640, 360);
    expectCovers(plan, 640, 0, 360);
  });

  it('fills the right strip from the last column for a shift left', () => {
    const plan = shiftPlan(-5, 640, 360, 30, 30);
    expect(plan.shifted).toEqual({
      sx: 5,
      sy: 30,
      sw: 635,
      sh: 30,
      dx: 0,
      dy: 30,
      dw: 635,
      dh: 30,
    });
    expect(plan.strip).toEqual({ sx: 639, sy: 30, sw: 1, sh: 30, dx: 635, dy: 30, dw: 5, dh: 30 });
    expectInside(plan, 640, 360);
    expectCovers(plan, 640, 30, 30);
  });

  it('keeps every draw inside the picture and covers the full width for any shift', () => {
    for (const shift of [0, 0.05, 0.6, 3.84, 19.2, 40.32, -12, 640, 900, -900]) {
      const plan = shiftPlan(shift, 640, 360);
      expectInside(plan, 640, 360);
      expectCovers(plan, 640, 0, 360);
    }
  });

  it('clamps a band to the picture and never moves it vertically', () => {
    const plan = shiftPlan(3, 640, 360, 350, 30);
    expectInside(plan, 640, 360);
    expectCovers(plan, 640, 350, 10);
  });

  it('draws one plain copy with no shift, and nothing for an empty picture or band', () => {
    expect(shiftPlan(0, 640, 360)).toEqual({
      shifted: { sx: 0, sy: 0, sw: 640, sh: 360, dx: 0, dy: 0, dw: 640, dh: 360 },
      strip: null,
    });
    expect(shiftPlan(Number.NaN, 640, 360).strip).toBeNull();
    expect(shiftPlan(2, 0, 360)).toEqual({ shifted: null, strip: null });
    expect(shiftPlan(2, 640, 360, 360, 10)).toEqual({ shifted: null, strip: null });
  });
});

describe('pictureCanvasSize', () => {
  it('caps a video at 640 wide and keeps its aspect ratio', () => {
    expect(PICTURE_MAX_WIDTH).toBe(640);
    expect(pictureCanvasSize(1920, 1080, 'video')).toEqual({ width: 640, height: 360 });
    expect(pictureCanvasSize(3840, 1600, 'video')).toEqual({ width: 640, height: 267 });
    expect(pictureCanvasSize(1080, 1920, 'video')).toEqual({ width: 640, height: 1138 });
  });

  it('never makes a video wider than the video itself', () => {
    expect(pictureCanvasSize(426, 240, 'video')).toEqual({ width: 426, height: 240 });
    expect(pictureCanvasSize(640, 480, 'video')).toEqual({ width: 640, height: 480 });
  });

  it('gives a height of at least 1 for a very wide video', () => {
    expect(pictureCanvasSize(5000, 1, 'video')).toEqual({ width: 640, height: 1 });
  });

  it('keeps a canvas source at its own size', () => {
    expect(pictureCanvasSize(960, 540, 'canvas')).toEqual({ width: 960, height: 540 });
    expect(pictureCanvasSize(320, 180, 'canvas')).toEqual({ width: 320, height: 180 });
  });

  it('gives 0 × 0 when the source has no size', () => {
    expect(pictureCanvasSize(0, 0, 'video')).toEqual({ width: 0, height: 0 });
    expect(pictureCanvasSize(1920, 0, 'video')).toEqual({ width: 0, height: 0 });
    expect(pictureCanvasSize(Number.NaN, 720, 'video')).toEqual({ width: 0, height: 0 });
    expect(pictureCanvasSize(Infinity, 720, 'canvas')).toEqual({ width: 0, height: 0 });
  });
});
