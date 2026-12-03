import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  HANDSET_KEY_CAPS,
  HANDSET_PARTS,
  frameLayout,
  handsetLayout,
  type Size,
} from '../../../src/content/shared/frame-layout';
import { intersects, type Box } from '../../../src/content/shared/layout';
import { PROPERTY_RUNS } from '../arbitraries';

const windowArb = fc.record({
  width: fc.integer({ min: 1, max: 4000 }),
  height: fc.integer({ min: 1, max: 2400 }),
});

const badgeArb: fc.Arbitrary<Size> = fc.oneof(
  fc.constant({ width: 83, height: 13 }),
  fc.record({ width: fc.integer({ min: 0, max: 300 }), height: fc.integer({ min: 0, max: 40 }) }),
);

function insideStrip(b: Box, strip: Size): boolean {
  return (
    b.left >= 0 &&
    b.top >= 0 &&
    b.left + b.width <= strip.width &&
    b.top + b.height <= strip.height
  );
}

function noOverlap(boxes: readonly Box[]): boolean {
  return boxes.every((a, i) => boxes.slice(i + 1).every((b) => !intersects(a, b)));
}

describe('Feature: device-frame, task 28: the Handset drawing fits its strips', () => {
  it('no two parts overlap, and the centred parts stay clear of the control', () => {
    fc.assert(
      fc.property(windowArb, badgeArb, (win, badge) => {
        const layout = frameLayout('phone', { left: 0, top: 0, ...win });
        const { top, bottom } = handsetLayout(layout.top, layout.bottom, badge);

        const topParts = [top.badge, top.earpiece].filter((b): b is Box => b !== null);
        for (const part of topParts) expect(insideStrip(part, layout.top)).toBe(true);
        expect(noOverlap([top.lcd, ...topParts])).toBe(true);

        const centre = [...bottom.softKeys, ...bottom.keys];
        if (bottom.dpad !== null) centre.push(bottom.dpad);
        for (const part of centre) {
          expect(insideStrip(part, layout.bottom)).toBe(true);
          expect(part.left).toBeGreaterThanOrEqual(HANDSET_PARTS.edgeInset);
          expect(part.left + part.width + HANDSET_PARTS.clearGap).toBeLessThanOrEqual(
            bottom.control.left,
          );
        }
        expect(noOverlap([bottom.control, ...centre])).toBe(true);

        // All or nothing, and the keys never without the D-pad and soft keys.
        expect([0, HANDSET_KEY_CAPS.length]).toContain(bottom.keys.length);
        expect([0, 2]).toContain(bottom.softKeys.length);
        expect(bottom.softKeys.length === 2).toBe(bottom.dpad !== null);
        if (bottom.keys.length > 0) expect(bottom.dpad).not.toBeNull();
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('shows every part on any window from 360 x 360 up', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 360, max: 4000 }),
        fc.integer({ min: 360, max: 2400 }),
        (width, height) => {
          const layout = frameLayout('phone', { left: 0, top: 0, width, height });
          const { top, bottom } = handsetLayout(layout.top, layout.bottom, {
            width: 83,
            height: 13,
          });
          expect(top.badge).not.toBeNull();
          expect(top.earpiece).not.toBeNull();
          expect(bottom.dpad).not.toBeNull();
          expect(bottom.keys).toHaveLength(HANDSET_KEY_CAPS.length);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
