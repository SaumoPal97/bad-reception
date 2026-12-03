import { describe, expect, it } from 'vitest';
import {
  HANDSET_SCREEN_LIMITS,
  HANDSET_SLIM,
  HANDSET_SLIM_MAX_WIDTH,
  handsetFrame,
  phoneFrame,
  slimHandsetFrame,
} from '../../../src/content/shared/frame-layout';

const BADGE = { width: 83, height: 13 };
const X = HANDSET_SCREEN_LIMITS.x;

describe('slimHandsetFrame', () => {
  it('frames a 430 × 860 phone window with a top strip, thin sides and a chin', () => {
    const f = slimHandsetFrame({ left: 0, top: 0, width: 430, height: 860 }, BADGE);
    expect(HANDSET_SLIM).toMatchObject({ top: 44, side: 6, chin: 10 });
    expect(f.deck).toBe('slim');
    expect(f.scale).toBe(1);
    expect(f.body).toEqual({ left: 0, top: 0, width: 430, height: 860 });
    expect(f.backdrop).toEqual([]);
    expect(f.screen).toEqual({ left: 6, top: 44, width: 418, height: 806 });
    expect(f.top).toEqual({ left: 0, top: 0, width: 430, height: 44 });
    expect(f.bottom).toEqual({ left: 0, top: 850, width: 430, height: 10 });
    expect(f.left).toEqual({ left: 0, top: 44, width: 6, height: 806 });
    expect(f.right).toEqual({ left: 424, top: 44, width: 6, height: 806 });
  });

  it('puts every part on the top strip and no keys anywhere', () => {
    const { parts } = slimHandsetFrame({ left: 0, top: 0, width: 430, height: 860 }, BADGE);
    expect(parts.lcd).toEqual({ left: 10, top: 24, width: 35, height: 16 });
    expect(parts.control).toEqual({ left: 376, top: 2, width: 44, height: 40 });
    expect(parts.earpiece).toEqual({ left: 183, top: 7, width: 64, height: 10 });
    expect(parts.badge).toEqual({ left: 174, top: 25, width: 83, height: 13 });
    expect(parts.softKeys).toEqual([]);
    expect(parts.dpad).toBeNull();
    expect(parts.keys).toEqual([]);
  });

  it('keeps the screen above the chin at 320 px and drops what does not fit at 160 px', () => {
    const narrow = slimHandsetFrame({ left: 0, top: 0, width: 320, height: 600 }, BADGE);
    expect(narrow.screen).toEqual({ left: 6, top: 44, width: 308, height: 546 });
    expect(narrow.parts.earpiece).not.toBeNull();
    expect(narrow.parts.badge).not.toBeNull();

    const tiny = slimHandsetFrame({ left: 0, top: 0, width: 160, height: 600 }, BADGE);
    expect(tiny.parts.badge).toBeNull();
    expect(tiny.parts.earpiece).toBeNull();
  });

  it('shrinks the strips on a very short window so the Screen keeps half the height', () => {
    const f = slimHandsetFrame({ left: 0, top: 0, width: 430, height: 60 }, BADGE);
    expect(f.scale).toBeCloseTo(30 / 54, 12);
    expect(f.top.height).toBe(24);
    expect(f.bottom.height).toBe(5);
    expect(f.screen.height).toBe(31);
    expect(f.parts.earpiece).toBeNull();
    expect(f.parts.badge).toBeNull();
  });

  it('counts a broken window as 1 × 1 and still gives a Screen', () => {
    const f = slimHandsetFrame({ left: Number.NaN, top: 0, width: Number.NaN, height: -5 }, BADGE);
    expect(f.viewport).toEqual({ left: 0, top: 0, width: 1, height: 1 });
    expect(f.screen.width).toBeGreaterThan(0);
    expect(f.screen.height).toBeGreaterThan(0);
  });
});

describe('phoneFrame', () => {
  it('gives the Slim_Handset up to 600 px wide and the wide Handset above', () => {
    expect(HANDSET_SLIM_MAX_WIDTH).toBe(600);
    const slim = phoneFrame({ left: 0, top: 0, width: 600, height: 800 }, null, X, BADGE);
    expect(slim.deck).toBe('slim');
    const column = { left: 399, top: 0, width: 600, height: 758 };
    const viewport = { left: 0, top: 0, width: 1512, height: 758 };
    expect(phoneFrame(viewport, column, X, BADGE)).toEqual(
      handsetFrame(viewport, column, X, BADGE),
    );
    const justWide = { left: 0, top: 0, width: 601, height: 800 };
    expect(phoneFrame(justWide, null, X, BADGE).deck).not.toBe('slim');
  });
});
