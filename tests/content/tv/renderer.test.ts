import { describe, expect, it } from 'vitest';
import { readingForSignal } from '../../../src/content/shared/reading';
import { figureSchedule, rollSchedule } from '../../../src/content/shared/schedule';
import { tvLook, type TvLook } from '../../../src/content/tv/look';
import {
  CARD_SNOW_OPACITY,
  GRAIN_OPACITY_SHARE,
  GRAIN_RESIZE_SETTLE_MS,
  MAX_CARD_CANVAS_PX,
  SNOW_OPACITY_SHARE,
  cardCanvasSize,
  cornerMaskBox,
  cornerRadiusPx,
  edgeBleedWidthPx,
  fadeTrackOpacity,
  fallbackWashFilter,
  fitViewportScreen,
  layerOpacities,
  pictureNeeded,
  sanitiseDpr,
  scanlineImage,
  scanlinePattern,
  settleGrainSize,
  snapBox,
  snapBoxOut,
  startFade,
  startGrainSize,
  startSignOff,
  startTimeline,
  stepFade,
  stepSignOff,
  stepTimeline,
  testCardFadeMs,
  type GrainSizeTrack,
  type SignOffFrame,
  type TimelineFrame,
  type TvTimeline,
} from '../../../src/content/tv/renderer';

const SEED = 1234;

function lookAt(signal: number, overrides: Partial<TvLook> = {}, calm = false): TvLook {
  return { ...tvLook(readingForSignal(signal), calm), ...overrides };
}

/** Steps a fresh time line through the given times with one look and returns the last frame. */
function run(times: readonly number[], look: TvLook): TimelineFrame {
  let timeline: TvTimeline = startTimeline();
  let last = stepTimeline(timeline, look, SEED, Number.NaN, false);
  for (const t of times) {
    last = stepTimeline(timeline, look, SEED, t, false);
    timeline = last.timeline;
  }
  return last;
}

describe('snapBox and sanitiseDpr', () => {
  it('moves edges to whole device pixels', () => {
    expect(snapBox({ left: 10.3, top: 4.6, width: 100.4, height: 50.2 }, 1)).toEqual({
      left: 10,
      top: 5,
      width: 101,
      height: 50,
    });
    const snapped = snapBox({ left: 10.3, top: 0, width: 100, height: 50 }, 2);
    expect(snapped.left * 2).toBe(Math.round(snapped.left * 2));
    expect((snapped.left + snapped.width) * 2).toBe(Math.round((snapped.left + snapped.width) * 2));
  });

  it('gives an empty box for broken input and 1 for a broken ratio', () => {
    expect(snapBox({ left: Number.NaN, top: 0, width: 10, height: 10 }, 1)).toEqual({
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    });
    expect(sanitiseDpr(undefined)).toBe(1);
    expect(sanitiseDpr(0)).toBe(1);
    expect(sanitiseDpr(Infinity)).toBe(1);
    expect(sanitiseDpr(2)).toBe(2);
  });
});

describe('snapBoxOut', () => {
  it('moves every edge outwards to whole device pixels, so it covers the box', () => {
    // The fixture player at 1280 × 800: a 912 × 513 box centred at a top of 143.5 px. Snapped
    // to the nearest pixel its top would round in to 144 and leave a row of live video.
    expect(snapBoxOut({ left: 24, top: 143.5, width: 912, height: 513 }, 1)).toEqual({
      left: 24,
      top: 143,
      width: 912,
      height: 514,
    });
    expect(snapBoxOut({ left: 10.3, top: 4.6, width: 100.4, height: 50.2 }, 1)).toEqual({
      left: 10,
      top: 4,
      width: 101,
      height: 51,
    });
    // At 2 device px per CSS px, 10.3 moves out to 10 and 110.3 to 110.5.
    expect(snapBoxOut({ left: 10.3, top: 0, width: 100, height: 50 }, 2)).toEqual({
      left: 10,
      top: 0,
      width: 100.5,
      height: 50,
    });
  });

  it('keeps a whole-pixel box, gives no −0 and an empty box for broken input', () => {
    const box = { left: 0, top: 0, width: 640, height: 360 };
    expect(snapBoxOut(box, 1)).toEqual(box);
    const zero = snapBoxOut({ left: -0, top: -0, width: 1, height: 1 }, 1);
    expect(Object.is(zero.left, -0) || Object.is(zero.top, -0)).toBe(false);
    expect(snapBoxOut({ left: Number.NaN, top: 0, width: 10, height: 10 }, 1)).toEqual({
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    });
  });
});

describe('cornerMaskBox', () => {
  it('covers the whole Screen box, out to the device pixels around it', () => {
    const screen = { left: 0.5, top: -0.5, width: 912, height: 514 };
    expect(cornerMaskBox(screen, 1)).toEqual({ left: 0, top: 0, width: 912, height: 514 });
    const odd = cornerMaskBox({ left: 0, top: 0, width: 853.3, height: 480.2 }, 1.5);
    expect(odd.left).toBe(0);
    expect(odd.top).toBe(0);
    expect(odd.width).toBeGreaterThanOrEqual(853.3);
    expect(odd.height).toBeGreaterThanOrEqual(480.2);
    expect(odd.width * 1.5).toBeCloseTo(Math.round(odd.width * 1.5), 10);
  });
});

describe('fitViewportScreen', () => {
  it('keeps a whole-pixel box as it is', () => {
    const box = { left: 240, top: 56, width: 1040, height: 744 };
    expect(fitViewportScreen(box, 1)).toEqual(box);
  });

  it('moves every edge inwards to whole device pixels', () => {
    const fitted = fitViewportScreen({ left: 240.3, top: 56.6, width: 1000.2, height: 500.1 }, 1);
    expect(fitted).toEqual({ left: 241, top: 57, width: 999, height: 499 });
    // At 2 device px per CSS px, 10.3 moves in to 10.5 and 110.3 to 110.
    expect(fitViewportScreen({ left: 10.3, top: 0, width: 100, height: 50 }, 2)).toEqual({
      left: 10.5,
      top: 0,
      width: 99.5,
      height: 50,
    });
  });

  it('gives null for no box, a broken box or nothing left after snapping', () => {
    expect(fitViewportScreen(null, 1)).toBeNull();
    expect(fitViewportScreen({ left: Number.NaN, top: 0, width: 10, height: 10 }, 1)).toBeNull();
    expect(fitViewportScreen({ left: 0.2, top: 0, width: 0.6, height: 10 }, 1)).toBeNull();
    expect(fitViewportScreen({ left: 0, top: 0, width: 0, height: 0 }, 1)).toBeNull();
  });
});

describe('scanlines', () => {
  it('is 1 px every 3 px normally and 2 px every 4 px above 1440 px wide', () => {
    expect(scanlinePattern(1280, 1)).toEqual({ lineCssPx: 1, periodCssPx: 3 });
    expect(scanlinePattern(1920, 1)).toEqual({ lineCssPx: 2, periodCssPx: 4 });
  });

  it('rounds to whole device pixels on a fractional ratio', () => {
    const p = scanlinePattern(1280, 1.25);
    expect(p.lineCssPx * 1.25).toBeCloseTo(1, 10);
    expect(p.periodCssPx * 1.25).toBeCloseTo(4, 10);
  });

  it('draws hard-stopped dark lines and a phosphor tint from the palette', () => {
    const image = scanlineImage({ lineCssPx: 1, periodCssPx: 3 });
    expect(image).toBe(
      'repeating-linear-gradient(to bottom, rgba(0, 0, 0, 0.35) 0px, rgba(0, 0, 0, 0.35) 1px, ' +
        'rgba(242, 245, 220, 0.04) 1px, rgba(242, 245, 220, 0.04) 3px)',
    );
  });
});

describe('cornerRadiusPx', () => {
  it('is 6 % of the shorter side at full vignette and 0 at none', () => {
    expect(cornerRadiusPx(1, 640, 360, 1)).toBe(22);
    expect(cornerRadiusPx(0, 640, 360, 1)).toBe(0);
    expect(cornerRadiusPx(1, Number.NaN, 360, 1)).toBe(0);
  });
});

describe('layerOpacities', () => {
  it('is all zero at stage 0 with the static down', () => {
    expect(layerOpacities(lookAt(90), 0)).toEqual({
      backing: 0,
      snow: 0,
      scanlines: 0,
      glass: 0,
    });
  });

  it('draws the snow at 0.7 × snow, and at 0.9 under full static', () => {
    const look = lookAt(30);
    expect(SNOW_OPACITY_SHARE).toBe(0.7);
    expect(layerOpacities(look, 0).snow).toBeCloseTo(0.7 * look.snow, 10);
    // Heavy snow at stage 3: 0.7 × 0.65 at signal 30, and still below the static's 0.9 at 0.
    expect(layerOpacities(look, 0).snow).toBeCloseTo(0.455, 10);
    expect(layerOpacities(lookAt(0), 0).snow).toBeLessThan(0.9);
    expect(layerOpacities(look, 1)).toMatchObject({ backing: 1, snow: 0.9 });
  });
});

describe('fallbackWashFilter', () => {
  it('washes, warms and dims the live video from colourWash and dimming', () => {
    expect(fallbackWashFilter(lookAt(90, { colourWash: 1, dimming: 0.5 }))).toBe(
      'saturate(0.3) contrast(0.85) sepia(0.25) brightness(0.7)',
    );
  });

  it('adds the calm greyscale and blur', () => {
    expect(fallbackWashFilter(lookAt(90, { desaturation: 0.4, blur: 0.5 }))).toBe(
      'grayscale(0.4) blur(2px)',
    );
  });

  it('filters nothing for a clear look, and never carries the ghost or the roll', () => {
    expect(fallbackWashFilter(lookAt(90))).toBe('none');
    const ghostly = lookAt(90, { ghostStrength: 0.5, ghostOffset: 0.03, rollRate: 6 });
    expect(fallbackWashFilter(ghostly)).toBe('none');
    expect(fallbackWashFilter(lookAt(90, { colourWash: Number.NaN }))).toBe('none');
  });
});

describe('edgeBleedWidthPx', () => {
  it('is 3 % × colourBleed of the width, in whole device pixels', () => {
    expect(edgeBleedWidthPx(1, 1000, 1)).toBe(30);
    expect(edgeBleedWidthPx(0.5, 1280, 1)).toBe(19);
    expect(edgeBleedWidthPx(0.5, 1280, 2)).toBe(19);
    expect(edgeBleedWidthPx(0, 1000, 1)).toBe(0);
    expect(edgeBleedWidthPx(1, Number.NaN, 1)).toBe(0);
  });
});

describe('stepTimeline', () => {
  it('fades the static in over 300 ms and holds a change for 500 ms', () => {
    const on = lookAt(10, { staticShare: 1 });
    const off = lookAt(10, { staticShare: 0 });
    const start = stepTimeline(startTimeline(), on, SEED, 1000, false);
    expect(start.staticOpacity).toBe(0);
    const half = stepTimeline(start.timeline, on, SEED, 1150, false);
    expect(half.staticOpacity).toBeCloseTo(0.5, 10);
    const full = stepTimeline(half.timeline, on, SEED, 1300, false);
    expect(full.staticFull).toBe(true);

    const held = stepTimeline(full.timeline, off, SEED, 1400, false);
    expect(held.timeline.staticGuard.shown).toBe(true);
    const cleared = stepTimeline(held.timeline, off, SEED, 1500, false);
    expect(cleared.timeline.staticGuard.shown).toBe(false);
    expect(cleared.tear).toBe(1);
    const later = stepTimeline(cleared.timeline, off, SEED, 1650, false);
    expect(later.staticOpacity).toBeCloseTo(0.5, 10);
    expect(later.tear).toBeCloseTo(0.5, 10);
    const done = stepTimeline(later.timeline, off, SEED, 1800, false);
    expect(done.tear).toBe(0);
  });

  it('runs a started roll on its own clock to the end', () => {
    let t = 0;
    while (rollSchedule(SEED, 6, t) === null) t += 10;
    const rolling = lookAt(30, { rollRate: 6 });
    const start = stepTimeline(startTimeline(), rolling, SEED, t, false);
    expect(start.rollProgress).toBe(0);
    // The rate dropping to 0 mid-roll does not cut the roll short.
    const still = lookAt(30, { rollRate: 0 });
    const middle = stepTimeline(start.timeline, still, SEED, t + 700, false);
    expect(middle.rollProgress).toBeCloseTo(0.5, 10);
    const end = stepTimeline(middle.timeline, still, SEED, t + 1400, false);
    expect(end.rollProgress).toBeNull();
  });

  it('never rolls, tears or shows the figure in Calm_Mode', () => {
    const look = lookAt(10, { rollRate: 6, staticShare: 1, figureRate: 2 });
    const times = Array.from({ length: 400 }, (_, i) => i * 50);
    let timeline = startTimeline();
    for (const time of times) {
      const f = stepTimeline(timeline, look, SEED, time, true);
      expect(f.rollProgress).toBeNull();
      expect(f.tear).toBe(0);
      expect(f.figure).toBe(false);
      timeline = f.timeline;
    }
  });

  it('shows the figure only while the static is fully up', () => {
    let t = 1000;
    while (!figureSchedule(SEED, 2, t)) t += 10;
    const look = lookAt(5, { staticShare: 1, figureRate: 2 });
    expect(stepTimeline(startTimeline(), look, SEED, t, false).figure).toBe(false);
    const warmed = run([t - 400, t - 100], look);
    expect(warmed.staticFull).toBe(true);
    expect(stepTimeline(warmed.timeline, look, SEED, t, false).figure).toBe(true);
  });
});

describe('pictureNeeded', () => {
  it('is false at stage 0 and true from stage 1', () => {
    const quiet = stepTimeline(startTimeline(), lookAt(100), SEED, 0, false);
    expect(pictureNeeded(lookAt(100), quiet)).toBe(false);
    expect(pictureNeeded(lookAt(70), quiet)).toBe(true);
  });
});

describe('layerOpacities over a card', () => {
  it('keeps only a faint snow over a fully shown card', () => {
    const look = lookAt(0);
    expect(layerOpacities(look, 0, 1).snow).toBeCloseTo(CARD_SNOW_OPACITY, 10);
    expect(layerOpacities(look, 0, 0.5).snow).toBeCloseTo(
      (0.7 * look.snow + CARD_SNOW_OPACITY) / 2,
      10,
    );
    expect(layerOpacities(look, 1, 1).snow).toBe(0.9);
  });
});

describe('stepTimeline static override', () => {
  it('forces the static up and down through its guard', () => {
    const clear = lookAt(30);
    const up = stepTimeline(startTimeline(), clear, SEED, 0, false, true);
    expect(up.timeline.staticGuard.shown).toBe(true);
    const held = stepTimeline(up.timeline, clear, SEED, 400, false, false);
    expect(held.timeline.staticGuard.shown).toBe(true);
    const down = stepTimeline(held.timeline, clear, SEED, 500, false, false);
    expect(down.timeline.staticGuard.shown).toBe(false);
  });
});

describe('cardCanvasSize', () => {
  it('is the Screen in device pixels at scale 1', () => {
    expect(cardCanvasSize(640, 360, 2)).toEqual({ width: 1280, height: 720, scale: 1 });
    expect(cardCanvasSize(1280, 720, 1)).toEqual({ width: 1280, height: 720, scale: 1 });
  });

  it('drops to a whole fraction of device pixels above the cap', () => {
    const size = cardCanvasSize(3000, 1500, 2);
    expect(size).toEqual({ width: 3000, height: 1500, scale: 2 });
    expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(MAX_CARD_CANVAS_PX);
  });

  it('is empty for a broken size', () => {
    expect(cardCanvasSize(Number.NaN, 360, 1)).toEqual({ width: 0, height: 0, scale: 1 });
    expect(cardCanvasSize(640, 0, 1)).toEqual({ width: 0, height: 0, scale: 1 });
  });
});

describe('stepSignOff', () => {
  interface Step {
    readonly sign: SignOffFrame;
    readonly time: TimelineFrame;
  }

  /** Steps the Sign_Off and the time line together, as the renderer does each frame. */
  function simulator(): (t: number, offAir: boolean, calm?: boolean) => Step {
    let track = startSignOff();
    let timeline = startTimeline();
    return (t, offAir, calm = false) => {
      const sign = stepSignOff(track, offAir, calm, t, timeline.staticGuard);
      track = sign.track;
      const look = lookAt(offAir ? 0 : 30, {}, calm);
      const time = stepTimeline(timeline, look, SEED, t, calm, sign.staticWish);
      timeline = time.timeline;
      return { sign, time };
    };
  }

  /** Steps every 50 ms from `from` to `to` inclusive and returns each step by time. */
  function runFrom(
    step: (t: number, offAir: boolean, calm?: boolean) => Step,
    from: number,
    to: number,
    offAir: boolean,
  ): Map<number, Step> {
    const out = new Map<number, Step>();
    for (let t = from; t <= to; t += 50) out.set(t, step(t, offAir));
    return out;
  }

  function at(steps: Map<number, Step>, t: number): Step {
    const s = steps.get(t);
    if (s === undefined) throw new Error(`no step at ${t}`);
    return s;
  }

  it('plays static, then the slate, then the Test_Card on entering stage 5', () => {
    const step = simulator();
    runFrom(step, 0, 950, false);
    const s = runFrom(step, 1000, 5500, true);

    expect(at(s, 1000).sign.phase).toBe('static');
    expect(at(s, 1000).sign.staticWish).toBe(true);
    expect(at(s, 1500).time.staticOpacity).toBe(1);
    expect(at(s, 1500).sign.slateOpacity).toBe(0);
    // The slate comes up unseen under the full static, 700 ms in.
    expect(at(s, 1700).sign.track.slateGuard.shown).toBe(true);

    expect(at(s, 2000).sign.phase).toBe('slate');
    expect(at(s, 2000).sign.slateOpacity).toBe(1);
    expect(at(s, 2000).time.timeline.staticGuard.shown).toBe(false);
    expect(at(s, 2300).time.staticOpacity).toBe(0);
    expect(at(s, 2500).time.figure).toBe(false);

    expect(at(s, 4500).sign.phase).toBe('testCard');
    expect(at(s, 4500).sign.cardOpacity).toBe(0);
    expect(at(s, 4650).sign.cardOpacity).toBeCloseTo(0.5, 10);
    expect(at(s, 4650).sign.slateOpacity).toBe(1);
    // The slate goes once the card covers it.
    expect(at(s, 4800).sign.cardOpacity).toBe(1);
    expect(at(s, 4800).sign.track.slateGuard.shown).toBe(false);
    expect(at(s, 5500).sign.slateOpacity).toBe(0);
    expect(at(s, 5500).sign.cardOpacity).toBe(1);
  });

  it('fades the Test_Card out on leaving stage 5 and plays again on the next entry', () => {
    const step = simulator();
    runFrom(step, 0, 950, false);
    runFrom(step, 1000, 6950, true);
    const left = runFrom(step, 7000, 7950, false);
    expect(at(left, 7000).sign.phase).toBeNull();
    expect(at(left, 7000).sign.staticWish).toBeNull();
    expect(at(left, 7150).sign.cardOpacity).toBeCloseTo(0.5, 10);
    expect(at(left, 7300).sign.cardOpacity).toBe(0);
    expect(step(8000, true).sign.phase).toBe('static');
  });

  it('goes straight to the Test_Card for a renderer created at stage 5', () => {
    const step = simulator();
    const s = runFrom(step, 0, 1000, true);
    expect(at(s, 0).sign.phase).toBe('testCard');
    expect(at(s, 0).sign.staticWish).toBe(false);
    expect(at(s, 0).sign.track.cardGuard.shown).toBe(true);
    expect(at(s, 300).sign.cardOpacity).toBe(1);
    for (const { sign } of s.values()) expect(sign.track.slateGuard.shown).toBe(false);
  });

  it('plays no Sign_Off in Calm_Mode and fades the card over 1000 ms', () => {
    const step = simulator();
    step(0, false, true);
    const entry = step(1000, true, true);
    expect(entry.sign.phase).toBe('testCard');
    expect(entry.sign.staticWish).toBe(false);
    expect(step(1500, true, true).sign.cardOpacity).toBeCloseTo(0.5, 10);
    expect(testCardFadeMs(true)).toBe(1000);
    expect(testCardFadeMs(false)).toBe(300);
  });
});

describe('Calm_Mode noise layer', () => {
  it('draws the fixed grain at 0.35 × grain, growing stage by stage', () => {
    const opacities = [70, 50, 30, 10].map((signal) => {
      const look = lookAt(signal, {}, true);
      expect(look.snow).toBe(0);
      const o = layerOpacities(look, 0).snow;
      expect(o).toBeCloseTo(GRAIN_OPACITY_SHARE * look.grain, 10);
      return o;
    });
    for (let i = 1; i < opacities.length; i += 1) {
      expect(opacities[i]).toBeGreaterThan(opacities[i - 1] ?? 1);
    }
  });

  it('follows the static while it fades and keeps the grain faint over a card', () => {
    const look = lookAt(0, {}, true);
    expect(layerOpacities(look, 1).snow).toBe(0.9);
    expect(layerOpacities(look, 0, 1).snow).toBeCloseTo(CARD_SNOW_OPACITY, 10);
  });
});

describe('stepTimeline when the Calm_Flag turns on', () => {
  it('fades the static out through its guard instead of cutting it', () => {
    const up = stepTimeline(startTimeline(), lookAt(10), SEED, 0, false, true);
    const calm = lookAt(10, {}, true);
    // Within 500 ms of the static coming up the guard holds it.
    const held = stepTimeline(up.timeline, calm, SEED, 300, true);
    expect(held.timeline.staticGuard.shown).toBe(true);
    const falling = stepTimeline(held.timeline, calm, SEED, 1000, true);
    expect(falling.timeline.staticGuard.shown).toBe(false);
    expect(falling.staticOpacity).toBe(1);
    expect(falling.tear).toBe(0);
    const half = stepTimeline(falling.timeline, calm, SEED, 1150, true);
    expect(half.staticOpacity).toBeCloseTo(0.5, 10);
    expect(stepTimeline(half.timeline, calm, SEED, 1300, true).staticOpacity).toBe(0);
  });
});

describe('stepFade', () => {
  it('fades like fadeOpacity while the length stays the same', () => {
    expect(fadeTrackOpacity(startFade(), 0)).toBe(0);
    expect(fadeTrackOpacity(startFade(true), 0)).toBe(1);
    const fade = stepFade(startFade(), true, 1000, 300);
    expect(fadeTrackOpacity(fade, 1000)).toBe(0);
    expect(fadeTrackOpacity(fade, 1150)).toBeCloseTo(0.5, 10);
    expect(fadeTrackOpacity(fade, 1300)).toBe(1);
    expect(fadeTrackOpacity(fade, Number.NaN)).toBe(1);
    expect(stepFade(fade, true, 1200, 300)).toBe(fade);
  });

  it('carries on from the current opacity when the length changes mid-fade', () => {
    const fast = stepFade(startFade(), true, 1000, 300);
    const slow = stepFade(fast, true, 1150, 1000);
    expect(fadeTrackOpacity(slow, 1150)).toBeCloseTo(0.5, 10);
    // The remaining half goes at the slow speed, 1 / 1000 per ms.
    expect(fadeTrackOpacity(slow, 1400)).toBeCloseTo(0.75, 10);
    expect(fadeTrackOpacity(slow, 1650)).toBe(1);
  });

  it('turns back from the current opacity when the fade reverses', () => {
    const fadingIn = stepFade(startFade(), true, 1000, 1000);
    const back = stepFade(fadingIn, false, 1500, 1000);
    expect(fadeTrackOpacity(back, 1500)).toBeCloseTo(0.5, 10);
    expect(fadeTrackOpacity(back, 1750)).toBeCloseTo(0.25, 10);
    expect(fadeTrackOpacity(back, 2000)).toBe(0);
  });
});

describe('stepSignOff when the Calm_Flag changes mid-fade', () => {
  /** The Test_Card's opacity every 50 ms from a renderer created at stage 5. */
  function cardRun(calmAt: (t: number) => boolean, to: number): number[] {
    let track = startSignOff();
    const staticGuard = startTimeline().staticGuard;
    const out: number[] = [];
    for (let t = 0; t <= to; t += 50) {
      const sign = stepSignOff(track, true, calmAt(t), t, staticGuard);
      track = sign.track;
      out.push(sign.cardOpacity);
    }
    return out;
  }

  function expectSmooth(values: readonly number[], fastestFadeMs: number): void {
    for (let i = 1; i < values.length; i += 1) {
      const step = (values[i] ?? 0) - (values[i - 1] ?? 0);
      expect(step).toBeGreaterThanOrEqual(0);
      expect(step).toBeLessThanOrEqual(50 / fastestFadeMs + 1e-9);
    }
  }

  it('slows the fade from where it is when calm turns on', () => {
    const values = cardRun((t) => t >= 150, 1000);
    expect(values[3]).toBeCloseTo(0.5, 10);
    expect(values[4]).toBeCloseTo(0.55, 10);
    expect(values[13]).toBe(1);
    expectSmooth(values, 300);
  });

  it('speeds the fade up from where it is when calm turns off', () => {
    const values = cardRun((t) => t < 500, 1000);
    expect(values[10]).toBeCloseTo(0.5, 10);
    expect(values[13]).toBe(1);
    expectSmooth(values, 300);
  });
});

describe('settleGrainSize', () => {
  const drawnAt = { width: 320, height: 180 };

  it('never redraws while the size matches or nothing is drawn yet', () => {
    const same = settleGrainSize(startGrainSize(), drawnAt, drawnAt, 0);
    expect(same.redraw).toBe(false);
    const empty = settleGrainSize(startGrainSize(), drawnAt, { width: 0, height: 0 }, 0);
    expect(empty.redraw).toBe(false);
  });

  it('waits out a resize drag, then redraws once at the settled size', () => {
    let track: GrainSizeTrack = startGrainSize();
    let drawn = drawnAt;
    const redraws: number[] = [];
    for (let i = 0; i * 16 <= 4000; i += 1) {
      const t = i * 16;
      // A drag changes the size every frame until 2000 ms, then it stays put.
      const wanted = t < 2000 ? { width: 100 + i, height: 90 } : { width: 160, height: 90 };
      const step = settleGrainSize(track, wanted, drawn, t);
      track = step.track;
      if (step.redraw) {
        redraws.push(t);
        drawn = wanted;
      }
    }
    expect(redraws).toHaveLength(1);
    expect(redraws[0]).toBeGreaterThanOrEqual(2000 + GRAIN_RESIZE_SETTLE_MS);
    expect(redraws[0]).toBeLessThan(2000 + GRAIN_RESIZE_SETTLE_MS + 16);
  });
});
