import { describe, expect, it } from 'vitest';
import {
  ANTENNA_GLYPH,
  BAR_COUNT,
  BAR_GAP_PX,
  BAR_WIDTH_PX,
  BASELINE_Y,
  INNER_HEIGHT,
  INNER_WIDTH,
  RAISE_MS,
  RAISE_PX,
  filledBars,
  indicatorBars,
  indicatorPlacement,
  indicatorRaised,
} from '../../../src/content/phone/indicator';
import {
  INDICATOR_HEIGHT,
  INDICATOR_WIDTH,
  LAYOUT_MARGIN,
  intersects,
  type Box,
} from '../../../src/content/shared/layout';

const VIEWPORT: Box = { left: 0, top: 0, width: 1280, height: 800 };
const ORIGIN = { left: 0, top: 0 };

describe('indicatorBars', () => {
  it('draws five bottom-aligned bars 4 px wide, 2 px apart, 4 to 16 px tall', () => {
    const bars = indicatorBars(3);
    expect(bars).toHaveLength(BAR_COUNT);
    expect(bars.map((b) => b.height)).toEqual([4, 7, 10, 13, 16]);
    for (const bar of bars) {
      expect(bar.width).toBe(BAR_WIDTH_PX);
      expect(bar.y + bar.height).toBe(BASELINE_Y);
      expect(bar.x).toBeGreaterThanOrEqual(0);
      expect(bar.y).toBeGreaterThanOrEqual(0);
      expect(bar.x + bar.width).toBeLessThanOrEqual(INNER_WIDTH);
      expect(bar.y + bar.height).toBeLessThanOrEqual(INNER_HEIGHT);
      expect(Number.isInteger(bar.x) && Number.isInteger(bar.y)).toBe(true);
    }
    for (let i = 1; i < bars.length; i += 1) {
      const prev = bars[i - 1];
      const bar = bars[i];
      if (prev === undefined || bar === undefined) throw new Error('missing bar');
      expect(bar.x - (prev.x + prev.width)).toBe(BAR_GAP_PX);
    }
  });

  it('fills exactly the first `bars` bars', () => {
    for (let n = 0; n <= 5; n += 1) {
      const bars = indicatorBars(n);
      expect(bars.filter((b) => b.filled)).toHaveLength(n);
      expect(bars.map((b) => b.filled)).toEqual(bars.map((_, i) => i < n));
    }
  });

  it('clamps broken bar counts', () => {
    expect(filledBars(Number.NaN)).toBe(0);
    expect(filledBars(-1)).toBe(0);
    expect(filledBars(7)).toBe(5);
    expect(filledBars(2.7)).toBe(2);
  });

  it('keeps the antenna mast inside the plate and left of the first bar', () => {
    const firstBar = indicatorBars(0)[0];
    if (firstBar === undefined) throw new Error('missing bar');
    for (const r of ANTENNA_GLYPH) {
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThan(firstBar.x);
      expect(r.y + r.height).toBeLessThanOrEqual(BASELINE_Y);
    }
  });
});

describe('indicatorPlacement', () => {
  it('falls back to the top right of the viewport with no feed', () => {
    expect(indicatorPlacement(null, [], VIEWPORT, ORIGIN, 1)).toEqual({
      left: VIEWPORT.width - LAYOUT_MARGIN - INDICATOR_WIDTH,
      top: LAYOUT_MARGIN,
      lift: RAISE_PX,
    });
  });

  it('sits at the top right of the feed area', () => {
    const feed: Box = { left: 300, top: 53, width: 600, height: 747 };
    expect(indicatorPlacement(feed, [], VIEWPORT, ORIGIN, 1)).toEqual({
      left: 900 - LAYOUT_MARGIN - INDICATOR_WIDTH,
      top: 53 + LAYOUT_MARGIN,
      lift: RAISE_PX,
    });
  });

  it('moves below a navigation bar and stays clear of it, raised or not', () => {
    const feed: Box = { left: 300, top: 0, width: 600, height: 800 };
    const nav: Box = { left: 0, top: 0, width: 1280, height: 53 };
    const placed = indicatorPlacement(feed, [nav], VIEWPORT, ORIGIN, 1);
    expect(placed).not.toBeNull();
    if (placed === null) return;
    const rest: Box = {
      left: placed.left,
      top: placed.top,
      width: INDICATOR_WIDTH,
      height: INDICATOR_HEIGHT,
    };
    expect(intersects(rest, nav)).toBe(false);
    expect(intersects({ ...rest, top: rest.top - placed.lift }, nav)).toBe(false);
  });

  it('does not step up past the top of the viewport', () => {
    const feed: Box = { left: 300, top: -8, width: 600, height: 900 };
    const placed = indicatorPlacement(feed, [], VIEWPORT, ORIGIN, 1);
    expect(placed?.top).toBe(0);
    expect(placed?.lift).toBe(0);
  });

  it('snaps to device pixels and converts to host coordinates', () => {
    const feed: Box = { left: 300, top: 10.3, width: 600.3, height: 500 };
    expect(indicatorPlacement(feed, [], VIEWPORT, ORIGIN, 2)).toEqual({
      left: 852.5,
      top: 18.5,
      lift: RAISE_PX,
    });
    expect(indicatorPlacement(null, [], VIEWPORT, { left: 10, top: 20 }, 1)).toEqual({
      left: VIEWPORT.width - LAYOUT_MARGIN - INDICATOR_WIDTH - 10,
      top: LAYOUT_MARGIN - 20,
      lift: RAISE_PX,
    });
  });

  it('is null for a broken origin or a viewport too small for the plate', () => {
    expect(indicatorPlacement(null, [], VIEWPORT, { left: Number.NaN, top: 0 }, 1)).toBeNull();
    const tiny: Box = { left: 0, top: 0, width: 30, height: 10 };
    expect(indicatorPlacement(null, [], tiny, ORIGIN, 1)).toBeNull();
  });
});

describe('indicatorRaised', () => {
  it('is up for RAISE_MS after a use, in normal mode only', () => {
    expect(indicatorRaised(1000, 1000, false)).toBe(true);
    expect(indicatorRaised(1000, 1000 + RAISE_MS - 1, false)).toBe(true);
    expect(indicatorRaised(1000, 1000 + RAISE_MS, false)).toBe(false);
    expect(indicatorRaised(1000, 1000, true)).toBe(false);
    expect(indicatorRaised(null, 1000, false)).toBe(false);
    expect(indicatorRaised(Number.NaN, 1000, false)).toBe(false);
  });
});
