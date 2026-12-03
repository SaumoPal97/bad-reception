import { describe, expect, it } from 'vitest';
import {
  FRAME_STRIPS,
  bareLayout,
  frameLayout,
} from '../../../src/content/shared/frame-layout';

const vp = (width: number, height: number) => ({ left: 0, top: 0, width, height });

describe('frameLayout', () => {
  it('gives the TV Screen inside the full-size strips on a 1280 x 800 window', () => {
    const layout = frameLayout('tv', vp(1280, 800));
    expect(layout.scale).toBe(1);
    expect(layout.screen).toEqual({ left: 16, top: 16, width: 1248, height: 728 });
    expect(layout.top).toEqual({ left: 0, top: 0, width: 1280, height: 16 });
    expect(layout.bottom).toEqual({ left: 0, top: 744, width: 1280, height: 56 });
    expect(layout.left).toEqual({ left: 0, top: 16, width: 16, height: 728 });
    expect(layout.right).toEqual({ left: 1264, top: 16, width: 16, height: 728 });
  });

  it('gives the handset Screen on a 480 x 360 window at full size', () => {
    const layout = frameLayout('phone', vp(480, 360));
    expect(layout.scale).toBe(1);
    expect(layout.screen).toEqual({ left: 10, top: 28, width: 460, height: 276 });
    expect(FRAME_STRIPS.phone).toEqual({ top: 28, right: 10, bottom: 56, left: 10 });
  });

  it('shrinks the strips on a very small window', () => {
    const layout = frameLayout('tv', vp(100, 60));
    expect(layout.scale).toBeLessThan(1);
    expect(layout.screen).toEqual({ left: 6, top: 6, width: 88, height: 31 });
    expect(layout.screen.height).toBeGreaterThanOrEqual(30);
  });

  it('counts a NaN or empty viewport as 1 x 1 px', () => {
    const layout = frameLayout('tv', { left: Number.NaN, top: 0, width: Number.NaN, height: 0 });
    expect(layout.viewport).toEqual({ left: 0, top: 0, width: 1, height: 1 });
    expect(layout.screen).toEqual({ left: 0, top: 0, width: 1, height: 1 });
  });

  it('bareLayout makes the Screen the whole viewport', () => {
    const layout = bareLayout(vp(800, 600));
    expect(layout.screen).toEqual({ left: 0, top: 0, width: 800, height: 600 });
    expect(layout.top.height).toBe(0);
    expect(layout.bottom.height).toBe(0);
    expect(layout.left.width).toBe(0);
    expect(layout.right.width).toBe(0);
  });
});
