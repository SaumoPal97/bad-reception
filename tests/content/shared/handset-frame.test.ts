import { describe, expect, it } from 'vitest';
import {
  HANDSET_KEY_CAPS,
  HANDSET_SCREEN_LIMITS,
  handsetFrame,
} from '../../../src/content/shared/frame-layout';
import { intersects, type Box } from '../../../src/content/shared/layout';

// The badge plate for "BAD RECEPTION" at 1×, as in handset-layout.test.ts.
const BADGE = { width: 83, height: 13 };

const vp = (width: number, height: number): Box => ({ left: 0, top: 0, width, height });

// The operator's measurements on the real sites at a 1512 × 758 window.
const INSTAGRAM_POST: Box = { left: 330, top: 120, width: 470, height: 610 };
const INSTAGRAM_REEL: Box = { left: 553, top: 16, width: 406, height: 726 };
const X_PRIMARY: Box = { left: 399, top: 0, width: 600, height: 758 };

function partBoxes(frame: ReturnType<typeof handsetFrame>): Box[] {
  const p = frame.parts;
  const boxes: Box[] = [p.lcd, p.control, ...p.softKeys, ...p.keys];
  for (const b of [p.badge, p.earpiece, p.dpad]) if (b !== null) boxes.push(b);
  return boxes;
}

describe('handsetFrame', () => {
  it('puts a 470 px Screen over the Instagram home column at 1512 x 758', () => {
    const f = handsetFrame(vp(1512, 758), INSTAGRAM_POST, HANDSET_SCREEN_LIMITS.instagram, BADGE);
    expect(f.deck).toBe('keypad');
    expect(f.scale).toBe(1);
    expect(f.body).toEqual({ left: 318, top: 12, width: 494, height: 734 });
    expect(f.screen).toEqual({ left: 330, top: 56, width: 470, height: 528 });
    // Taller than it is wide.
    expect(f.screen.height).toBeGreaterThan(f.screen.width);
    expect(f.top).toEqual({ left: 318, top: 12, width: 494, height: 44 });
    expect(f.bottom).toEqual({ left: 318, top: 584, width: 494, height: 162 });
    expect(f.left).toEqual({ left: 318, top: 56, width: 12, height: 528 });
    expect(f.right).toEqual({ left: 800, top: 56, width: 12, height: 528 });
    expect(f.backdrop).toEqual([
      { left: 0, top: 0, width: 1512, height: 12 },
      { left: 0, top: 746, width: 1512, height: 12 },
      { left: 0, top: 12, width: 318, height: 734 },
      { left: 812, top: 12, width: 700, height: 734 },
    ]);
  });

  it('draws every part of the full Keypad_Deck at 1512 x 758', () => {
    const { parts } = handsetFrame(
      vp(1512, 758),
      INSTAGRAM_POST,
      HANDSET_SCREEN_LIMITS.instagram,
      BADGE,
    );
    expect(parts.earpiece).toEqual({ left: 533, top: 19, width: 64, height: 10 });
    expect(parts.lcd).toEqual({ left: 330, top: 36, width: 35, height: 16 });
    expect(parts.badge).toEqual({ left: 524, top: 37, width: 83, height: 13 });
    expect(parts.control).toEqual({ left: 756, top: 594, width: 44, height: 40 });
    expect(parts.dpad).toEqual({ left: 547, top: 596, width: 36, height: 36 });
    expect(parts.softKeys).toEqual([
      { left: 485, top: 607, width: 48, height: 14 },
      { left: 597, top: 607, width: 48, height: 14 },
    ]);
    expect(parts.keys).toHaveLength(HANDSET_KEY_CAPS.length);
    expect(parts.keys[0]).toEqual({ left: 465, top: 642, width: 56, height: 18 });
    expect(parts.keys[2]).toEqual({ left: 609, top: 642, width: 56, height: 18 });
    expect(parts.keys[11]).toEqual({ left: 609, top: 714, width: 56, height: 18 });
  });

  it('follows the Reels video and the X primary column', () => {
    const reel = handsetFrame(vp(1512, 758), INSTAGRAM_REEL, HANDSET_SCREEN_LIMITS.instagram, BADGE);
    expect(reel.screen).toEqual({ left: 553, top: 56, width: 406, height: 528 });
    const x = handsetFrame(vp(1512, 758), X_PRIMARY, HANDSET_SCREEN_LIMITS.x, BADGE);
    expect(x.screen).toEqual({ left: 399, top: 56, width: 600, height: 528 });
    expect(x.body.width).toBe(624);
  });

  it('limits the width to the site and centres a 420 px Screen with no column', () => {
    const wide = handsetFrame(
      vp(1512, 758),
      { left: 0, top: 0, width: 1512, height: 758 },
      HANDSET_SCREEN_LIMITS.instagram,
      BADGE,
    );
    expect(wide.screen.width).toBe(480);
    expect(wide.screen.left + wide.screen.width / 2).toBe(756);
    const narrow = handsetFrame(
      vp(1512, 758),
      { left: 700, top: 0, width: 200, height: 400 },
      HANDSET_SCREEN_LIMITS.x,
      BADGE,
    );
    expect(narrow.screen.width).toBe(360);
    const none = handsetFrame(vp(1512, 758), null, HANDSET_SCREEN_LIMITS.instagram, BADGE);
    expect(none.screen).toEqual({ left: 546, top: 56, width: 420, height: 528 });
  });

  it('keeps the body inside the window when the column is near an edge', () => {
    const f = handsetFrame(
      vp(1512, 758),
      { left: 0, top: 0, width: 470, height: 600 },
      HANDSET_SCREEN_LIMITS.instagram,
      BADGE,
    );
    expect(f.body.left).toBe(0);
    expect(f.screen.left).toBe(12);
  });

  it('uses the Deck_Strip on a short window before the Screen drops below 320 px', () => {
    const f = handsetFrame(vp(1280, 500), null, HANDSET_SCREEN_LIMITS.instagram, BADGE);
    expect(f.deck).toBe('strip');
    expect(f.bottom.height).toBe(56);
    expect(f.screen.height).toBe(376);
    expect(f.parts.keys).toHaveLength(12);
    expect(f.parts.dpad).not.toBeNull();
    // 550 px tall is the first height with the full deck: 550 - 24 - 44 - 162 = 320.
    expect(handsetFrame(vp(1280, 549), null, HANDSET_SCREEN_LIMITS.x, BADGE).deck).toBe('strip');
    const at550 = handsetFrame(vp(1280, 550), null, HANDSET_SCREEN_LIMITS.x, BADGE);
    expect(at550.deck).toBe('keypad');
    expect(at550.screen.height).toBe(320);
  });

  it('takes the whole width of a window narrower than the body, with no Backdrop', () => {
    const f = handsetFrame(
      vp(360, 740),
      { left: 0, top: 0, width: 360, height: 740 },
      HANDSET_SCREEN_LIMITS.instagram,
      BADGE,
    );
    expect(f.body).toEqual({ left: 0, top: 0, width: 360, height: 740 });
    expect(f.screen).toEqual({ left: 12, top: 44, width: 336, height: 534 });
    expect(f.backdrop).toEqual([]);
    const boxes = partBoxes(f);
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => expect(intersects(a, b)).toBe(false)));
  });

  it('shrinks everything on a tiny window and keeps a 1 x 1 Screen at 1 x 1', () => {
    const tiny = handsetFrame(vp(1, 1), null, HANDSET_SCREEN_LIMITS.x, BADGE);
    expect(tiny.screen).toEqual({ left: 0, top: 0, width: 1, height: 1 });
    expect(tiny.backdrop).toEqual([]);
    const short = handsetFrame(vp(1280, 120), null, HANDSET_SCREEN_LIMITS.x, BADGE);
    expect(short.scale).toBeLessThan(1);
    expect(short.screen.height).toBeGreaterThanOrEqual(60);
  });

  it('ignores a broken column box', () => {
    for (const column of [
      { left: Number.NaN, top: 0, width: 470, height: 600 },
      { left: 330, top: 0, width: 0, height: 600 },
      { left: 330, top: 0, width: Infinity, height: 600 },
    ]) {
      const f = handsetFrame(vp(1512, 758), column, HANDSET_SCREEN_LIMITS.instagram, BADGE);
      expect(f.screen).toEqual({ left: 546, top: 56, width: 420, height: 528 });
    }
  });
});
