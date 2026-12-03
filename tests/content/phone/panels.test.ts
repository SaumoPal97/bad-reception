import { describe, expect, it } from 'vitest';
import {
  CALM_LABEL_GAP_PX,
  CALM_LABEL_HEIGHT_PX,
  CALM_LABEL_SCALE,
  PANEL_MARGIN_PX,
  PANEL_ROW_GAP,
  SEARCHING_BASE_PERIOD_MS,
  SEARCHING_PAD_PER_SCALE,
  SIGNAL_GLYPH_HEIGHT,
  SIGNAL_GLYPH_WIDTH,
  calmLabelBox,
  calmLabelLayout,
  panelLayout,
  panelMessage,
  panelRowGap,
  panelScale,
  panelTextBox,
  searchingPanelLayout,
  signalGlyph,
  stackPanelBitmap,
  startPanels,
  stepCalmLabel,
  stepPanels,
  type PanelInput,
  type PanelState,
  type PixelBitmap,
  type SearchingInnerPanel,
} from '../../../src/content/phone/panels';
import { startGuard } from '../../../src/content/shared/flash-guard';
import { intersects, type Box } from '../../../src/content/shared/layout';
import { GLYPHS, GLYPH_HEIGHT, textBitmap } from '../../../src/content/shared/bitmap-font';
import { NO_SERVICE, SEARCHING } from '../../../src/content/shared/messages';
import { dutySchedule } from '../../../src/content/shared/schedule';

function bit(b: PixelBitmap, x: number, y: number): number {
  return b.bits[y * b.width + x] ?? 0;
}

/** The on bits of `whole` inside the given window, as a bitmap of the window's size. */
function crop(whole: PixelBitmap, x0: number, y0: number, w: number, h: number): number[] {
  const out: number[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) out.push(bit(whole, x0 + x, y0 + y));
  }
  return out;
}

describe('panel messages', () => {
  it('use the Messages from messages.ts, every character of which has a glyph', () => {
    expect(panelMessage('searching')).toBe(SEARCHING);
    expect(panelMessage('noService')).toBe(NO_SERVICE);
    for (const text of [SEARCHING, NO_SERVICE]) {
      for (const char of text) expect(GLYPHS.has(char)).toBe(true);
    }
  });
});

describe('signalGlyph', () => {
  it('is a fixed-size 1-bit picture with the given number of solid bars', () => {
    for (const filled of [0, 1, 5]) {
      const g = signalGlyph(filled);
      expect(g.width).toBe(SIGNAL_GLYPH_WIDTH);
      expect(g.height).toBe(SIGNAL_GLYPH_HEIGHT);
      expect(g.bits.length).toBe(g.width * g.height);
      expect([...g.bits].every((b) => b === 0 || b === 1)).toBe(true);
    }
    // The centre column of the first bar (x 8) sits 1 row above the baseline: solid with
    // one filled bar, hollow with none.
    const baseline = SIGNAL_GLYPH_HEIGHT - 1;
    expect(bit(signalGlyph(1), 8, baseline - 1)).toBe(1);
    expect(bit(signalGlyph(0), 8, baseline - 1)).toBe(0);
    // The second bar is hollow with one filled bar.
    expect(bit(signalGlyph(1), 12, baseline - 1)).toBe(0);
    // Broken counts are clamped.
    expect(signalGlyph(Number.NaN).bits).toEqual(signalGlyph(0).bits);
    expect(signalGlyph(9).bits).toEqual(signalGlyph(5).bits);
  });
});

describe('panel layout', () => {
  it('puts the glyph row above the Message, both centred, with the text from textBitmap', () => {
    for (const kind of ['searching', 'noService'] as const) {
      const layout = panelLayout(kind);
      const text = textBitmap(panelMessage(kind));
      const { bitmap } = layout;
      const gapRows = panelRowGap(kind);
      expect(gapRows).toBe(kind === 'searching' ? 3 : PANEL_ROW_GAP);
      expect(bitmap.width).toBe(Math.max(SIGNAL_GLYPH_WIDTH, text.width));
      expect(bitmap.height).toBe(SIGNAL_GLYPH_HEIGHT + gapRows + GLYPH_HEIGHT);
      expect(layout.glyphY).toBe(0);
      expect(layout.textY).toBe(SIGNAL_GLYPH_HEIGHT + gapRows);
      expect(layout.textWidth).toBe(text.width);
      expect(layout.textHeight).toBe(GLYPH_HEIGHT);
      expect(layout.glyphWidth).toBe(SIGNAL_GLYPH_WIDTH);
      expect(layout.glyphHeight).toBe(SIGNAL_GLYPH_HEIGHT);
      expect(layout.textX).toBe(Math.floor((bitmap.width - text.width) / 2));
      expect(layout.glyphX).toBe(Math.floor((bitmap.width - SIGNAL_GLYPH_WIDTH) / 2));
      const textBits = crop(bitmap, layout.textX, layout.textY, text.width, text.height);
      expect(textBits).toEqual([...text.bits]);
      const glyph = signalGlyph(kind === 'searching' ? 1 : 0);
      const glyphBits = crop(bitmap, layout.glyphX, 0, glyph.width, glyph.height);
      expect(glyphBits).toEqual([...glyph.bits]);
      // Nothing is drawn in the gap rows.
      const gap = crop(bitmap, 0, SIGNAL_GLYPH_HEIGHT, bitmap.width, gapRows);
      expect(gap.every((b) => b === 0)).toBe(true);
    }
  });

  it('centres the narrower part when the glyph is wider than the text', () => {
    const glyph = signalGlyph(1);
    const text = textBitmap('No');
    const layout = stackPanelBitmap(glyph, text);
    expect(layout.bitmap.width).toBe(glyph.width);
    expect(layout.glyphX).toBe(0);
    expect(layout.textX).toBe(Math.floor((glyph.width - text.width) / 2));
  });
});

describe('panelScale', () => {
  const { bitmap } = panelLayout('searching');

  it('is 3× on wide feeds and 2× below 360 px', () => {
    expect(panelScale(600, 800, bitmap.width, bitmap.height)).toBe(3);
    expect(panelScale(359, 800, bitmap.width, bitmap.height)).toBe(2);
  });

  it('steps down to 2× then 1× when the message does not fit, never fractional', () => {
    // A 200 × 20 picture needs 616 px at 3× and 416 px at 2×, with the margins.
    expect(panelScale(616, 800, 200, 20)).toBe(3);
    expect(panelScale(615, 800, 200, 20)).toBe(2);
    expect(panelScale(416, 800, 200, 20)).toBe(2);
    expect(panelScale(415, 800, 200, 20)).toBe(1);
    // Too short for 2×: 2 × 20 + 2 × 8 = 56 px are needed.
    expect(panelScale(800, 55, 200, 20)).toBe(1);
    expect(panelScale(10, 10, bitmap.width, bitmap.height)).toBe(1);
    expect(2 * PANEL_MARGIN_PX).toBe(16);
  });

  it('is 1 for broken inputs', () => {
    expect(panelScale(Number.NaN, 800, 10, 10)).toBe(1);
    expect(panelScale(600, 800, 0, 10)).toBe(1);
  });
});

describe('panelTextBox', () => {
  it('centres the scaled picture on whole device pixels', () => {
    const box = panelTextBox(601, 400, 100, 24, 3, 2);
    expect(box.width).toBe(300);
    expect(box.height).toBe(72);
    expect(box.left * 2).toBe(Math.round(box.left * 2));
    expect(box.top * 2).toBe(Math.round(box.top * 2));
    expect(Math.abs(box.left - (601 - 300) / 2)).toBeLessThanOrEqual(0.25);
    expect(box.top).toBe((400 - 72) / 2);
  });

  it('treats a broken device pixel ratio as 1', () => {
    const box = panelTextBox(301, 101, 10, 10, 2, Number.NaN);
    expect(Number.isInteger(box.left)).toBe(true);
    expect(Number.isInteger(box.top)).toBe(true);
  });
});

describe('searchingPanelLayout', () => {
  const stack = panelLayout('searching');
  const { bitmap } = stack;
  const area = (width: number, height: number): Box => ({ left: 40, top: 96, width, height });

  /** Asserts the content lies inside the inner panel with border + padding on every side. */
  function expectContained(inner: SearchingInnerPanel, areaBox: Box): void {
    const { box, content, glyph, text, border, padding } = inner;
    // Float tolerance for ratios such as 1.5, whose device pixels are not exact in binary.
    const clear = border + padding - 1e-9;
    expect(content.left - box.left).toBeGreaterThanOrEqual(clear);
    expect(content.top - box.top).toBeGreaterThanOrEqual(clear);
    expect(box.left + box.width - (content.left + content.width)).toBeGreaterThanOrEqual(clear);
    expect(box.top + box.height - (content.top + content.height)).toBeGreaterThanOrEqual(clear);
    for (const part of [glyph, text]) {
      expect(part.left).toBeGreaterThanOrEqual(content.left);
      expect(part.top).toBeGreaterThanOrEqual(content.top);
      expect(part.left + part.width).toBeLessThanOrEqual(content.left + content.width);
      expect(part.top + part.height).toBeLessThanOrEqual(content.top + content.height);
    }
    // The inner panel is inside the feed area (feed-area coordinates start at 0, 0).
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.left + box.width).toBeLessThanOrEqual(areaBox.width);
    expect(box.top + box.height).toBeLessThanOrEqual(areaBox.height);
  }

  it('centres a 3× bordered inner panel with 12 px padding in a 600 px feed area', () => {
    const feed = area(600, 800);
    const layout = searchingPanelLayout(feed, 1);
    expect(layout.fill).toEqual({ left: 0, top: 0, width: 600, height: 800 });
    const inner = layout.inner;
    expect(inner).not.toBe(null);
    if (inner === null) return;
    expect(inner.scale).toBe(3);
    expect(inner.border).toBe(2);
    expect(inner.padding).toBe(3 * SEARCHING_PAD_PER_SCALE);
    expect(inner.content.width).toBe(bitmap.width * 3);
    expect(inner.content.height).toBe(bitmap.height * 3);
    expect(inner.box.width).toBe(bitmap.width * 3 + 2 * (2 + 12));
    expect(inner.box.height).toBe(bitmap.height * 3 + 2 * (2 + 12));
    expect(inner.box.left).toBe(Math.round((600 - inner.box.width) / 2));
    expect(inner.box.top).toBe(Math.round((800 - inner.box.height) / 2));
    expect(inner.content.left).toBe(inner.box.left + 14);
    expect(inner.content.top).toBe(inner.box.top + 14);
    // The glyph row sits above the Message, both from the stacked bitmap.
    expect(inner.glyph.top).toBe(inner.content.top);
    expect(inner.glyph.width).toBe(SIGNAL_GLYPH_WIDTH * 3);
    expect(inner.text.top).toBe(inner.content.top + stack.textY * 3);
    expect(inner.text.top).toBeGreaterThanOrEqual(inner.glyph.top + inner.glyph.height);
    expect(inner.text.width).toBe(textBitmap(SEARCHING).width * 3);
    expectContained(inner, feed);
  });

  it('uses 2× below 360 px, with whole-device-pixel corners', () => {
    const feed = area(340, 600);
    const inner = searchingPanelLayout(feed, 2).inner;
    expect(inner).not.toBe(null);
    if (inner === null) return;
    expect(inner.scale).toBe(2);
    expect(inner.border).toBe(2);
    expect(inner.padding).toBe(8);
    for (const v of [inner.box.left, inner.box.top, inner.content.left, inner.content.top]) {
      expect(Number.isInteger(v * 2)).toBe(true);
    }
    expectContained(inner, feed);
  });

  it('steps down to 1× with a 1 px border when 2× does not fit, never fractional', () => {
    // At 2× the inner panel is bitmap.height × 2 + 20 px tall, more than 70 − 16.
    const feed = area(340, 70);
    const inner = searchingPanelLayout(feed, 1.5).inner;
    expect(inner).not.toBe(null);
    if (inner === null) return;
    expect(inner.scale).toBe(1);
    expect(inner.border).toBe(1);
    expect(inner.padding).toBe(4);
    expect(inner.content.width).toBe(bitmap.width);
    expectContained(inner, feed);
    // A wide but short area steps down from 3× as well.
    const short = searchingPanelLayout(area(800, bitmap.height * 3 + 2 * 14 + 15), 1).inner;
    expect(short?.scale).toBe(2);
  });

  it('shows only the fill when the inner panel does not fit at 1×', () => {
    const layout = searchingPanelLayout(area(60, 30), 1);
    expect(layout.inner).toBe(null);
    expect(layout.fill).toEqual({ left: 0, top: 0, width: 60, height: 30 });
    // 1× needs the bitmap, 2 × (1 + 4) of border and padding and 2 × 8 of margin.
    const fitWidth = bitmap.width + 10 + 2 * PANEL_MARGIN_PX;
    expect(searchingPanelLayout(area(fitWidth - 1, 400), 1).inner).toBe(null);
    expect(searchingPanelLayout(area(fitWidth, 400), 1).inner?.scale).toBe(1);
    // A broken area gives an empty fill and no inner panel.
    const broken = searchingPanelLayout({ left: 0, top: 0, width: NaN, height: -5 }, NaN);
    expect(broken).toEqual({ fill: { left: 0, top: 0, width: 0, height: 0 }, inner: null });
  });

  it('never returns −0', () => {
    const sizes: readonly (readonly [number, number])[] = [
      [600, 800],
      [340, 600],
      [-0, -0],
      [60, 30],
    ];
    for (const [w, h] of sizes) {
      const layout = searchingPanelLayout({ left: -0, top: -0, width: w, height: h }, 1);
      const boxes: Box[] = [layout.fill];
      if (layout.inner !== null) {
        const { box, content, glyph, text } = layout.inner;
        boxes.push(box, content, glyph, text);
      }
      for (const b of boxes) {
        for (const v of [b.left, b.top, b.width, b.height]) expect(Object.is(v, -0)).toBe(false);
      }
    }
  });
});

describe('stepPanels', () => {
  const look = (searchingShare: number, noService: boolean): PanelInput['look'] => ({
    searchingShare,
    noService,
  });
  const run = (state: PanelState, input: Omit<PanelInput, 'nowMs'>, nowMs: number) =>
    stepPanels(state, { ...input, nowMs });

  it('shows No Service at stage 5 with a 300 ms fade, in normal and calm mode', () => {
    for (const calm of [false, true]) {
      const base = { look: look(0, true), calm, seed: 7, hasArea: true };
      const first = run(startPanels(), base, 1000);
      expect(first.state.noService.shown).toBe(true);
      expect(first.noServiceOpacity).toBe(0);
      expect(run(first.state, base, 1150).noServiceOpacity).toBeCloseTo(0.5, 6);
      expect(run(first.state, base, 1300).noServiceOpacity).toBe(1);
      expect(first.searchingOpacity).toBe(0);
    }
  });

  it('never shows Searching with No Service, in calm mode or without a feed area', () => {
    const seed = 11;
    const searchingAt = (l: PanelInput['look'], calm: boolean, hasArea: boolean, t: number) =>
      run(startPanels(), { look: l, calm, seed, hasArea }, t).state.searching.shown;
    for (let t = 0; t < 60_000; t += 250) {
      expect(searchingAt(look(1, true), false, true, t)).toBe(false);
      expect(searchingAt(look(1, false), true, true, t)).toBe(false);
      expect(searchingAt(look(1, false), false, false, t)).toBe(false);
    }
    // With share 1 and nothing in the way it shows at once.
    expect(searchingAt(look(1, false), false, true, 0)).toBe(true);
  });

  it('follows the Searching Schedule through its Flash_Guard', () => {
    const seed = 3;
    const share = 0.6;
    const input = { look: look(share, false), calm: false, seed, hasArea: true };
    let state = startPanels();
    let lastChange: number | null = null;
    let shown = false;
    for (let t = 0; t <= 60_000; t += 16) {
      state = run(state, input, t).state;
      if (state.searching.shown !== shown) {
        if (lastChange !== null) expect(t - lastChange).toBeGreaterThanOrEqual(500);
        lastChange = t;
        shown = state.searching.shown;
      }
      // Runs are at least 500 ms, so the guard never lags the schedule by more than a frame.
      if (t > 0) {
        const wanted = dutySchedule(seed, share, t, SEARCHING_BASE_PERIOD_MS);
        const wantedBefore = dutySchedule(seed, share, t - 16, SEARCHING_BASE_PERIOD_MS);
        if (wanted === wantedBefore) expect(state.searching.shown).toBe(wanted);
      }
    }
    expect(lastChange).not.toBeNull();
  });
});

describe('calm searching label', () => {
  const layout = calmLabelLayout();
  const { width: w, height: h } = layout;
  const viewport: Box = { left: 0, top: 0, width: 1280, height: 800 };
  const indicator: Box = { left: 1232, top: 8, width: 40, height: 20 };

  it('is a 24 px plate with SEARCHING from the Bitmap_Font at 2×', () => {
    const text = textBitmap(SEARCHING);
    expect(h).toBe(CALM_LABEL_HEIGHT_PX);
    expect(h).toBe(24);
    expect(CALM_LABEL_SCALE).toBe(2);
    expect(layout.bitmap.width).toBe(text.width);
    expect([...layout.bitmap.bits]).toEqual([...text.bits]);
    expect(layout.textHeight).toBe(GLYPH_HEIGHT * 2);
    expect(layout.textWidth).toBe(text.width * 2);
    expect(w).toBe(layout.textWidth + 2 * layout.textLeft);
    // The lettering sits inside the 1 px border, centred vertically.
    expect(layout.textTop).toBeGreaterThanOrEqual(1);
    expect(layout.textTop + layout.textHeight).toBeLessThanOrEqual(h - 1);
    expect(h - layout.textHeight - 2 * layout.textTop).toBeLessThanOrEqual(1);
  });

  it('goes immediately left of the indicator, centred on it, when that is clear', () => {
    const box = calmLabelBox(indicator, [], viewport, w, h, 1);
    expect(box).toEqual({
      left: indicator.left - CALM_LABEL_GAP_PX - w,
      top: indicator.top + (indicator.height - h) / 2,
      width: w,
      height: h,
    });
  });

  it('goes below the indicator when the left spot would cover navigation', () => {
    const nav: Box = { left: 1168, top: 0, width: 60, height: 30 };
    const box = calmLabelBox(indicator, [nav], viewport, w, h, 1);
    expect(box).toEqual({
      left: indicator.left + indicator.width - w,
      top: indicator.top + indicator.height + CALM_LABEL_GAP_PX,
      width: w,
      height: h,
    });
    expect(box !== null && intersects(box, nav)).toBe(false);
    expect(box !== null && intersects(box, indicator)).toBe(false);
  });

  it('goes below, inside the viewport, when the left spot would leave the viewport', () => {
    const atLeft: Box = { left: 8, top: 8, width: 40, height: 20 };
    const box = calmLabelBox(atLeft, [], viewport, w, h, 1);
    expect(box).toEqual({ left: 0, top: 28 + CALM_LABEL_GAP_PX, width: w, height: h });
  });

  it('is null when no spot beside the indicator is clear', () => {
    const tiny: Box = { left: 0, top: 0, width: 60, height: 40 };
    const small: Box = { left: 12, top: 8, width: 40, height: 20 };
    expect(calmLabelBox(small, [], tiny, w, h, 1)).toBe(null);
    const wall: Box = { left: 0, top: 0, width: 1228, height: 800 };
    expect(calmLabelBox(indicator, [wall], viewport, w, h, 1)).toBe(null);
  });

  it('snaps its corner to whole device pixels', () => {
    const odd: Box = { left: 1232.3, top: 8.3, width: 40, height: 20 };
    const box = calmLabelBox(odd, [], viewport, w, h, 2);
    expect(box).not.toBe(null);
    if (box === null) return;
    expect(Number.isInteger(box.left * 2)).toBe(true);
    expect(Number.isInteger(box.top * 2)).toBe(true);
  });

  it('shows only in Calm_Mode at stage 4, fading in over 300 ms', () => {
    const stage4 = { bars: 1, noService: false } as const;
    const on = stepCalmLabel(startGuard(), { look: stage4, calm: true, placed: true, nowMs: 0 });
    expect(on.state.shown).toBe(true);
    expect(on.opacity).toBe(0);
    const later = stepCalmLabel(on.state, { look: stage4, calm: true, placed: true, nowMs: 300 });
    expect(later.opacity).toBe(1);
    const normal = stepCalmLabel(startGuard(), {
      look: stage4,
      calm: false,
      placed: true,
      nowMs: 0,
    });
    expect(normal.state.shown).toBe(false);
    const stage5 = stepCalmLabel(startGuard(), {
      look: { bars: 0, noService: true },
      calm: true,
      placed: true,
      nowMs: 0,
    });
    expect(stage5.state.shown).toBe(false);
    const stage3 = stepCalmLabel(startGuard(), {
      look: { bars: 2, noService: false },
      calm: true,
      placed: true,
      nowMs: 0,
    });
    expect(stage3.state.shown).toBe(false);
  });

  it('hides at once when it has no spot', () => {
    const stage4 = { bars: 1, noService: false } as const;
    const shown = { shown: true, changedAtMs: 0 };
    const lost = stepCalmLabel(shown, { look: stage4, calm: true, placed: false, nowMs: 1000 });
    expect(lost.opacity).toBe(0);
    expect(lost.state).toEqual({ shown: false, changedAtMs: 1000 });
  });
});
