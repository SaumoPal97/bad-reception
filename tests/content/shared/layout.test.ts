import { describe, expect, it } from 'vitest';
import {
  INDICATOR_HEIGHT,
  INDICATOR_WIDTH,
  MASTHEAD_FALLBACK_PX,
  containRect,
  cutAround,
  intersects,
  noNegZero,
  noNegZeroBox,
  placeAntenna,
  placeIndicator,
  viewportScreenBox,
  type Box,
} from '../../../src/content/shared/layout';

const BROKEN: Box = { left: NaN, top: Infinity, width: -10, height: NaN };

describe('noNegZero', () => {
  it('turns −0 into 0 and leaves every other value alone', () => {
    expect(Object.is(noNegZero(-0), 0)).toBe(true);
    expect(Object.is(noNegZero(Math.round(-0.3)), 0)).toBe(true);
    expect(Object.is(noNegZero(Math.ceil(-0.5) / 2), 0)).toBe(true);
    expect(Object.is(noNegZero(0), 0)).toBe(true);
    expect(noNegZero(-1.5)).toBe(-1.5);
    expect(noNegZero(3)).toBe(3);
    expect(noNegZero(-Infinity)).toBe(-Infinity);
    expect(noNegZero(NaN)).toBeNaN();
  });

  it('normalises every field of a box', () => {
    const box = noNegZeroBox({ left: -0, top: -0, width: -0, height: 4 });
    expect(Object.is(box.left, 0)).toBe(true);
    expect(Object.is(box.top, 0)).toBe(true);
    expect(Object.is(box.width, 0)).toBe(true);
    expect(box.height).toBe(4);
  });
});

describe('intersects', () => {
  it('is false for boxes that only share an edge', () => {
    const a: Box = { left: 0, top: 0, width: 10, height: 10 };
    expect(intersects(a, { left: 10, top: 0, width: 10, height: 10 })).toBe(false);
    expect(intersects(a, { left: 5, top: 5, width: 10, height: 10 })).toBe(true);
  });
});

describe('containRect', () => {
  it('letterboxes a wide video in a 4:3 box', () => {
    const fitted = containRect({ left: 0, top: 0, width: 800, height: 600 }, 1920, 1080);
    expect(fitted.left).toBe(0);
    expect(fitted.width).toBe(800);
    expect(fitted.height).toBeCloseTo(450);
    expect(fitted.top).toBeCloseTo(75);
  });

  it('pillarboxes a 4:3 video in a 16:9 box', () => {
    expect(containRect({ left: 0, top: 0, width: 1280, height: 720 }, 640, 480)).toEqual({
      left: 160,
      top: 0,
      width: 960,
      height: 720,
    });
  });

  it('gives the whole box before the video has a size, and an empty box for a broken box', () => {
    const box: Box = { left: 10, top: 20, width: 300, height: 200 };
    expect(containRect(box, 0, 0)).toEqual(box);
    expect(containRect(BROKEN, 640, 480)).toEqual({ left: 0, top: 0, width: 0, height: 0 });
  });
});

describe('placeAntenna', () => {
  const screen: Box = { left: 0, top: 0, width: 640, height: 360 };

  it('falls back to the top-left corner when a control covers the top right', () => {
    const control: Box = { left: 500, top: 0, width: 140, height: 40 };
    expect(placeAntenna(screen, [control], 32)).toEqual({
      left: 8,
      top: 8,
      width: 32,
      height: 32,
    });
  });

  it('moves below a title bar that spans the top edge', () => {
    const titleBar: Box = { left: 0, top: 0, width: 640, height: 60 };
    expect(placeAntenna(screen, [titleBar], 32)).toEqual({
      left: 600,
      top: 68,
      width: 32,
      height: 32,
    });
  });

  it('returns null when every candidate is covered', () => {
    expect(placeAntenna(screen, [screen], 32)).toBeNull();
  });
});

describe('placeIndicator', () => {
  const viewport: Box = { left: 0, top: 0, width: 1280, height: 800 };
  const feed: Box = { left: 100, top: 0, width: 600, height: 800 };

  it("sits at the feed's top right with an 8 px margin", () => {
    expect(placeIndicator(feed, [], viewport, INDICATOR_WIDTH, INDICATOR_HEIGHT)).toEqual({
      left: 652,
      top: 8,
      width: 40,
      height: 20,
    });
  });

  it('moves below a top navigation bar it would overlap', () => {
    const header: Box = { left: 0, top: 0, width: 1280, height: 53 };
    expect(placeIndicator(feed, [header], viewport, INDICATOR_WIDTH, INDICATOR_HEIGHT)).toEqual({
      left: 652,
      top: 61,
      width: 40,
      height: 20,
    });
  });

  it('returns null when navigation covers the whole viewport', () => {
    expect(placeIndicator(feed, [viewport], viewport, 40, 20)).toBeNull();
  });
});

describe('cutAround', () => {
  it('trims the bottom of the feed area above a bottom navigation bar', () => {
    const area: Box = { left: 0, top: 0, width: 400, height: 800 };
    const bottomBar: Box = { left: 0, top: 740, width: 400, height: 60 };
    expect(cutAround(area, [bottomBar])).toEqual({ left: 0, top: 0, width: 400, height: 740 });
  });

  it('ignores broken avoid boxes and never throws on a broken area', () => {
    const area: Box = { left: 0, top: 0, width: 400, height: 800 };
    expect(cutAround(area, [BROKEN])).toEqual(area);
    expect(cutAround(BROKEN, [area])).toEqual({ left: 0, top: 0, width: 0, height: 0 });
  });
});

describe('viewportScreenBox', () => {
  const viewport: Box = { left: 0, top: 0, width: 1280, height: 800 };

  it('starts 56 px down when no masthead is found', () => {
    expect(MASTHEAD_FALLBACK_PX).toBe(56);
    expect(viewportScreenBox(viewport, null, null)).toEqual({
      left: 0,
      top: 56,
      width: 1280,
      height: 744,
    });
  });

  it('starts below the masthead and right of the side guide', () => {
    const masthead: Box = { left: 0, top: 0, width: 1280, height: 64 };
    const guide: Box = { left: 0, top: 64, width: 240, height: 736 };
    expect(viewportScreenBox(viewport, masthead, guide)).toEqual({
      left: 240,
      top: 64,
      width: 1040,
      height: 736,
    });
  });
});
