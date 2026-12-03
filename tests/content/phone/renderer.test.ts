import { describe, expect, it } from 'vitest';
import { blockSizePx, phoneLook } from '../../../src/content/phone/look';
import {
  CALM_BLUR_MAX_PX,
  GRAIN_OPACITY_SHARE,
  feedLayerKinds,
  phoneCalmFilter,
  phoneFeedArea,
  phoneLayerPlan,
  revealCoverBox,
  sanitisePhoneDpr,
} from '../../../src/content/phone/renderer';
import { intersects, type Box } from '../../../src/content/shared/layout';
import { readingForSignal } from '../../../src/content/shared/reading';

const VIEWPORT: Box = { left: 0, top: 0, width: 1280, height: 800 };

describe('phoneFeedArea', () => {
  it('is the feed box when it lies in the viewport and nothing overlaps it', () => {
    const feed: Box = { left: 300, top: 0, width: 600, height: 800 };
    expect(phoneFeedArea(feed, VIEWPORT, [], 1)).toEqual(feed);
  });

  it('clips a long feed to the viewport', () => {
    const feed: Box = { left: 300, top: -2000, width: 600, height: 9000 };
    expect(phoneFeedArea(feed, VIEWPORT, [], 1)).toEqual({
      left: 300,
      top: 0,
      width: 600,
      height: 800,
    });
  });

  it('cuts the navigation away so no part of the area covers it', () => {
    const feed: Box = { left: 300, top: 0, width: 600, height: 800 };
    const nav: Box = { left: 300, top: 0, width: 600, height: 53 };
    const area = phoneFeedArea(feed, VIEWPORT, [nav], 1);
    expect(area).toEqual({ left: 300, top: 53, width: 600, height: 747 });
    expect(area !== null && intersects(area, nav)).toBe(false);
  });

  it('snaps edges inwards to whole device pixels', () => {
    const feed: Box = { left: 300.3, top: 10.2, width: 600.1, height: 400.6 };
    const area = phoneFeedArea(feed, VIEWPORT, [], 2);
    expect(area).toEqual({ left: 300.5, top: 10.5, width: 599.5, height: 400 });
  });

  it('is null with no feed, a feed off screen, a fully covered feed or broken input', () => {
    const feed: Box = { left: 300, top: 0, width: 600, height: 800 };
    expect(phoneFeedArea(null, VIEWPORT, [], 1)).toBeNull();
    expect(phoneFeedArea({ ...feed, top: 900 }, VIEWPORT, [], 1)).toBeNull();
    expect(phoneFeedArea(feed, VIEWPORT, [feed], 1)).toBeNull();
    expect(phoneFeedArea({ ...feed, left: Number.NaN }, VIEWPORT, [], 1)).toBeNull();
  });

  it('sanitises the device pixel ratio', () => {
    expect(sanitisePhoneDpr(undefined)).toBe(1);
    expect(sanitisePhoneDpr(Number.NaN)).toBe(1);
    expect(sanitisePhoneDpr(0)).toBe(1);
    expect(sanitisePhoneDpr(100)).toBe(8);
    expect(sanitisePhoneDpr(2)).toBe(2);
  });
});

describe('feedLayerKinds', () => {
  it('builds the pixel and LCD layers only when the filters are usable', () => {
    expect(feedLayerKinds(true)).toEqual(['pixel', 'lcd', 'calm', 'grain']);
    expect(feedLayerKinds(false)).toEqual(['calm', 'grain']);
  });
});

describe('phoneCalmFilter', () => {
  it('is none for a normal-mode look', () => {
    expect(phoneCalmFilter(phoneLook(readingForSignal(10), false))).toBe('none');
  });

  it('gives blur, grayscale and brightness from the calm quantities', () => {
    const look = {
      ...phoneLook(readingForSignal(10), true),
      blur: 1,
      desaturation: 0.5,
      dimming: 0.5,
    };
    expect(phoneCalmFilter(look)).toBe(
      `blur(${CALM_BLUR_MAX_PX}px) grayscale(0.5) brightness(0.7)`,
    );
  });
});

describe('phoneLayerPlan', () => {
  it('draws nothing at stage 0, with or without the filters', () => {
    for (const usable of [true, false]) {
      for (const calm of [true, false]) {
        expect(phoneLayerPlan(readingForSignal(90), calm, usable)).toEqual({
          blockSize: 0,
          lcdOpacity: 0,
          calmFilter: 'none',
          grainOpacity: 0,
        });
      }
    }
  });

  it('uses pixel blocks and the LCD with the filters, and no calm layer in normal mode', () => {
    const stage2 = phoneLayerPlan(readingForSignal(50), false, true);
    expect(stage2.blockSize).toBe(blockSizePx(phoneLook(readingForSignal(50), false).pixelation));
    expect(stage2.blockSize).toBeGreaterThanOrEqual(2);
    expect(stage2.lcdOpacity).toBe(0);
    expect(stage2.calmFilter).toBe('none');
    expect(stage2.grainOpacity).toBe(0);

    const stage3 = phoneLayerPlan(readingForSignal(25), false, true);
    expect(stage3.lcdOpacity).toBeGreaterThanOrEqual(0.8);
    const stage4 = phoneLayerPlan(readingForSignal(5), false, true);
    expect(stage4.blockSize).toBeGreaterThan(stage2.blockSize);
    expect(stage4.blockSize).toBeLessThanOrEqual(12);
  });

  it.each([false, true])(
    'shows the LCD layer at opacity 0.8 over the blocks at signal 30 (calm %s)',
    (calm) => {
      const reading = readingForSignal(30);
      const plan = phoneLayerPlan(reading, calm, true);
      expect(plan.lcdOpacity).toBeCloseTo(0.8, 12);
      expect(plan.lcdOpacity).toBe(phoneLook(reading, calm).monochrome);
      expect(plan.blockSize).toBe(blockSizePx(phoneLook(reading, calm).pixelation));
      expect(plan.blockSize).toBeGreaterThanOrEqual(2);
      const kinds = feedLayerKinds(true);
      expect(kinds.indexOf('lcd')).toBeGreaterThan(kinds.indexOf('pixel'));
    },
  );

  it('fills the calm layer from the calm look in the Pixel_Fallback, in normal mode too', () => {
    const reading = readingForSignal(30);
    const calmLook = phoneLook(reading, true);
    const plan = phoneLayerPlan(reading, false, false);
    expect(plan.blockSize).toBe(0);
    expect(plan.lcdOpacity).toBe(0);
    expect(plan.calmFilter).toBe(phoneCalmFilter(calmLook));
    expect(plan.calmFilter).not.toBe('none');
    expect(plan.grainOpacity).toBeCloseTo(GRAIN_OPACITY_SHARE * calmLook.grain);
    expect(phoneLayerPlan(reading, true, false)).toEqual(plan);
  });

  it('keeps the stages apart in the Pixel_Fallback', () => {
    const plans = [70, 50, 30, 10].map((s) => phoneLayerPlan(readingForSignal(s), false, false));
    const keys = plans.map((p) => `${p.calmFilter}|${p.grainOpacity}`);
    expect(new Set(keys).size).toBe(plans.length);
  });
});

describe('revealCoverBox', () => {
  const AREA: Box = { left: 300, top: 53, width: 600, height: 747 };
  const IMAGE: Box = { left: 320, top: 100, width: 200, height: 160 };

  it('covers the bottom of the image, relative to the feed area, with the front', () => {
    expect(revealCoverBox(IMAGE, 120, AREA, 1)).toEqual({
      box: { left: 20, top: 87, width: 200, height: 120 },
      front: true,
    });
  });

  it('never reaches above the image', () => {
    const cover = revealCoverBox(IMAGE, 500, AREA, 1);
    expect(cover?.box).toEqual({ left: 20, top: 47, width: 200, height: 160 });
  });

  it('clips to the feed area and hides the front when the top edge is cut off', () => {
    const image: Box = { left: 320, top: 0, width: 200, height: 160 };
    expect(revealCoverBox(image, 160, AREA, 1)).toEqual({
      box: { left: 20, top: 0, width: 200, height: 107 },
      front: false,
    });
    const wide: Box = { left: 850, top: 100, width: 200, height: 160 };
    expect(revealCoverBox(wide, 160, AREA, 1)?.box.width).toBe(50);
  });

  it('snaps every edge outwards to whole device pixels', () => {
    const image: Box = { left: 320.3, top: 100.2, width: 200, height: 160.5 };
    const area: Box = { left: 0, top: 0, width: 1280, height: 800 };
    expect(revealCoverBox(image, 100, area, 2)).toEqual({
      box: { left: 320, top: 160.5, width: 200.5, height: 100.5 },
      front: true,
    });
  });

  it('is null with no cover, an image outside the area or broken input', () => {
    expect(revealCoverBox(IMAGE, 0, AREA, 1)).toBeNull();
    expect(revealCoverBox(IMAGE, Number.NaN, AREA, 1)).toBeNull();
    expect(revealCoverBox({ ...IMAGE, top: 900 }, 120, AREA, 1)).toBeNull();
    expect(revealCoverBox({ ...IMAGE, height: 0 }, 120, AREA, 1)).toBeNull();
    expect(revealCoverBox({ ...IMAGE, left: Number.NaN }, 120, AREA, 1)).toBeNull();
  });
});
