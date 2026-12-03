import { describe, expect, it } from 'vitest';
import { GLYPHS } from '../../../src/content/shared/bitmap-font';
import {
  HANDSET_KEY_CAPS,
  HANDSET_PARTS,
  frameLayout,
  handsetLayout,
} from '../../../src/content/shared/frame-layout';
import { intersects, type Box } from '../../../src/content/shared/layout';

// The badge plate for "BAD RECEPTION" at 1×: 73 px of lettering plus 5 px either side,
// 7 cap rows plus 3 px above and below.
const BADGE = { width: 83, height: 13 };

function stripsFor(width: number, height = 800) {
  const layout = frameLayout('phone', { left: 0, top: 0, width, height });
  return handsetLayout(layout.top, layout.bottom, BADGE);
}

describe('handsetLayout', () => {
  it('draws every part on a 1280 x 800 window, keys centred under the D-pad', () => {
    const { top, bottom } = stripsFor(1280);
    expect(top.lcd).toEqual({ left: 10, top: 6, width: 35, height: 16 });
    expect(top.badge).toEqual({ left: 51, top: 7, width: 83, height: 13 });
    expect(top.earpiece).toEqual({ left: 608, top: 9, width: 64, height: 10 });
    expect(bottom.control).toEqual({ left: 1226, top: 8, width: 44, height: 40 });
    expect(bottom.dpad).toEqual({ left: 627, top: 6, width: 28, height: 28 });
    expect(bottom.softKeys).toEqual([
      { left: 579, top: 14, width: 38, height: 12 },
      { left: 665, top: 14, width: 38, height: 12 },
    ]);
    expect(bottom.keys).toHaveLength(12);
    expect(bottom.keys[0]).toEqual({ left: 528, top: 38, width: 16, height: 12 });
    expect(bottom.keys[11]).toEqual({ left: 737, top: 38, width: 16, height: 12 });
  });

  it('keeps the keys on a 360 px window, clear of the control', () => {
    const { top, bottom } = stripsFor(360);
    expect(bottom.keys).toHaveLength(12);
    const last = bottom.keys[11];
    expect(last).toBeDefined();
    if (last === undefined) return;
    expect(last.left + last.width + HANDSET_PARTS.clearGap).toBeLessThanOrEqual(
      bottom.control.left,
    );
    expect(top.badge).not.toBeNull();
    expect(top.earpiece).not.toBeNull();
  });

  it('drops the keys before the D-pad on a narrower window, then the D-pad', () => {
    const at348 = stripsFor(348).bottom;
    expect(at348.keys).toEqual([]);
    expect(at348.dpad).not.toBeNull();
    expect(at348.softKeys).toHaveLength(2);
    const at240 = stripsFor(240).bottom;
    expect(at240.keys).toEqual([]);
    expect(at240.dpad).toBeNull();
    expect(at240.softKeys).toEqual([]);
    expect(at240.control.width).toBe(44);
  });

  it('drops the badge before the earpiece on a narrow top strip', () => {
    const { top } = stripsFor(300);
    expect(top.badge).toBeNull();
    expect(top.earpiece).not.toBeNull();
    expect(top.lcd.left).toBe(10);
  });

  it('drops the keys when the bottom strip is shrunk on a short window', () => {
    // 120 px tall: the strips shrink to scale 60 / 84, so the bottom strip is about 40 px.
    const { bottom } = stripsFor(1280, 120);
    expect(bottom.keys).toEqual([]);
    expect(bottom.dpad).not.toBeNull();
  });

  it('never overlaps two parts at full size', () => {
    const { top, bottom } = stripsFor(1280);
    const topBoxes = [top.lcd, top.badge, top.earpiece].filter((b): b is Box => b !== null);
    const bottomBoxes = [bottom.control, ...bottom.softKeys, ...bottom.keys];
    if (bottom.dpad !== null) bottomBoxes.push(bottom.dpad);
    for (const boxes of [topBoxes, bottomBoxes]) {
      boxes.forEach((a, i) => {
        boxes.slice(i + 1).forEach((b) => expect(intersects(a, b)).toBe(false));
      });
    }
  });

  it('gives only the LCD window and the control for a broken size', () => {
    const plan = handsetLayout(
      { width: Number.NaN, height: -4 },
      { width: Infinity, height: 0 },
      { width: Number.NaN, height: 13 },
    );
    expect(plan.top.badge).toBeNull();
    expect(plan.top.earpiece).toBeNull();
    expect(plan.bottom.keys).toEqual([]);
    expect(plan.bottom.dpad).toBeNull();
    expect(plan.bottom.control).toEqual({ left: 0, top: 0, width: 44, height: 40 });
  });

  it('has twelve key caps, 1 to 9, *, 0 and #, each with a Bitmap_Font glyph', () => {
    expect(HANDSET_KEY_CAPS.join('')).toBe('123456789*0#');
    for (const cap of HANDSET_KEY_CAPS) expect(GLYPHS.has(cap)).toBe(true);
  });
});
