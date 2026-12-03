import { describe, expect, it } from 'vitest';
import { indicatorPlacement, RAISE_PX } from '../../../src/content/phone/indicator';
import {
  confineIndicator,
  confineToArea,
  phoneFeedArea,
} from '../../../src/content/phone/renderer';
import { INDICATOR_HEIGHT, INDICATOR_WIDTH, type Box } from '../../../src/content/shared/layout';

// The operator's narrow try-it page: 360 × 740, the TV first and the handset below it.
const VIEWPORT: Box = { left: 0, top: 0, width: 360, height: 740 };
const ORIGIN = { left: 0, top: 0 };

/** The indicator as the Phone_Renderer places it for a feed box. */
function placeFor(feed: Box | null): ReturnType<typeof confineIndicator> {
  const area = feed === null ? null : phoneFeedArea(feed, VIEWPORT, [], 1);
  const placed = indicatorPlacement(area, [], VIEWPORT, ORIGIN, 1);
  return confineIndicator(placed, feed !== null, area, ORIGIN);
}

describe('confineIndicator (try-it-page task 26.2)', () => {
  it('hides the indicator while the Phone_Screen is below the fold', () => {
    // Before the fix, the placement fell back to the viewport's top right, over the title.
    const below: Box = { left: 40, top: 900, width: 280, height: 420 };
    const raw = indicatorPlacement(null, [], VIEWPORT, ORIGIN, 1);
    expect(raw).not.toBeNull();
    expect(placeFor(below)).toBeNull();
  });

  it('hides it while the Phone_Screen is above the viewport', () => {
    expect(placeFor({ left: 40, top: -600, width: 280, height: 420 })).toBeNull();
  });

  it('keeps it at the top right of the Phone_Screen when the screen is in view', () => {
    const feed: Box = { left: 40, top: 100, width: 280, height: 420 };
    expect(placeFor(feed)).toEqual({ left: 320 - 8 - INDICATOR_WIDTH, top: 108, lift: RAISE_PX });
  });

  it('hides it when too little of the screen shows to hold it', () => {
    // Only 15 px of the screen show at the bottom of the viewport, less than the 20 px plate.
    expect(placeFor({ left: 40, top: 725, width: 280, height: 420 })).toBeNull();
  });

  it('keeps it inside a screen cut by the top of the viewport', () => {
    // 40 px of the screen show at the top. The plate sits LAYOUT_MARGIN (8 px) below the
    // visible top and is 20 px tall, so it ends at 28 px and fits.
    const feed: Box = { left: 40, top: -380, width: 280, height: 420 };
    const placed = placeFor(feed);
    expect(placed).not.toBeNull();
    if (placed === null) return;
    const area = phoneFeedArea(feed, VIEWPORT, [], 1);
    expect(area).not.toBeNull();
    if (area === null) return;
    expect(placed.top).toBeGreaterThanOrEqual(area.top);
    expect(placed.top + INDICATOR_HEIGHT).toBeLessThanOrEqual(area.top + area.height);
    expect(placed.top - placed.lift).toBeGreaterThanOrEqual(area.top);
  });

  it('shows it when the visible part is exactly as tall as the margin and the plate', () => {
    // 28 px = 8 px margin + 20 px plate: the plate's bottom edge touches the screen's.
    const placed = placeFor({ left: 40, top: -392, width: 280, height: 420 });
    expect(placed).toEqual({ left: 320 - 8 - INDICATOR_WIDTH, top: 8, lift: RAISE_PX });
  });

  it('hides it when the visible part is too short for the margin and the plate', () => {
    // 26 px show at the top. The plate would run from 8 to 28 px, 2 px past the screen, and
    // the placement does not move it up against the margin, so it is hidden.
    expect(placeFor({ left: 40, top: -394, width: 280, height: 420 })).toBeNull();
  });

  it('drops the step-up when it would leave the visible part of the screen', () => {
    // 21 px of the screen show at the bottom. The plate is clamped to the viewport's bottom
    // (720 to 740 px) and fits, but stepping up 2 px would leave the screen at 719 px.
    const placed = placeFor({ left: 40, top: 719, width: 280, height: 420 });
    expect(placed).toEqual({ left: 320 - 8 - INDICATOR_WIDTH, top: 720, lift: 0 });
  });

  it('leaves the placement alone with no Feed_Region (the viewport is the anchor)', () => {
    const raw = indicatorPlacement(null, [], VIEWPORT, ORIGIN, 1);
    expect(confineIndicator(raw, false, null, ORIGIN)).toBe(raw);
    expect(placeFor(null)).toEqual(raw);
  });

  it('gives null for no placement and uses the host origin', () => {
    expect(confineIndicator(null, true, VIEWPORT, ORIGIN)).toBeNull();
    const area: Box = { left: 100, top: 100, width: 100, height: 100 };
    // Host at (100, 100): the placement (10, 10) is (110, 110) in the viewport.
    expect(confineIndicator({ left: 10, top: 10, lift: 2 }, true, area, area)).toEqual({
      left: 10,
      top: 10,
      lift: 2,
    });
    expect(confineIndicator({ left: 70, top: 10, lift: 2 }, true, area, area)).toBeNull();
  });
});

describe('confineToArea', () => {
  const area: Box = { left: 40, top: 100, width: 280, height: 420 };

  it('keeps a box inside the area and drops one that leaves it', () => {
    const inside: Box = { left: 200, top: 108, width: 72, height: 24 };
    expect(confineToArea(inside, true, area)).toBe(inside);
    expect(confineToArea({ ...inside, top: 90 }, true, area)).toBeNull();
    expect(confineToArea({ ...inside, left: 300 }, true, area)).toBeNull();
  });

  it('drops every box when the area is out of view, and keeps it with no Feed_Region', () => {
    const box: Box = { left: 200, top: 8, width: 72, height: 24 };
    expect(confineToArea(box, true, null)).toBeNull();
    expect(confineToArea(box, false, null)).toBe(box);
    expect(confineToArea(null, false, area)).toBeNull();
  });

  it('drops a broken box', () => {
    expect(confineToArea({ left: NaN, top: 120, width: 10, height: 10 }, true, area)).toBeNull();
  });
});
