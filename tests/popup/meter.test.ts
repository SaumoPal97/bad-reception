import { describe, expect, it } from 'vitest';
import { GLYPHS, textBitmap } from '../../src/content/shared/bitmap-font';
import { cssColour } from '../../src/content/shared/colour';
import {
  CAP_ROWS,
  deviceScale,
  drawMeter,
  drawTitle,
  filledBarCount,
  METER_DIGITS_LEFT,
  METER_DIGITS_TOP,
  METER_HEIGHT_UNITS,
  METER_WIDTH_UNITS,
  meterPlan,
  TITLE_TEXT,
  titlePlan,
  type PixelPlan,
} from '../../src/popup/meter';
import { POPUP_PALETTE } from '../../src/popup/palette';

const SCALES = [1, 2, 3, 5];
const DISPLAYED = [0, 1, 7, 42, 79, 99, 100];

/** Every rect has whole coordinates, a positive size and lies inside the canvas. */
function expectInside(plan: PixelPlan): void {
  for (const r of plan.rects) {
    for (const v of [r.x, r.y, r.width, r.height]) expect(Number.isInteger(v)).toBe(true);
    expect(r.width).toBeGreaterThan(0);
    expect(r.height).toBeGreaterThan(0);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width).toBeLessThanOrEqual(plan.width);
    expect(r.y + r.height).toBeLessThanOrEqual(plan.height);
    expect(Object.keys(POPUP_PALETTE)).toContain(r.colour);
  }
}

/** The lit cells of a glyph's cap-height rows, as "x,y" in units from (left, top). */
function glyphCells(char: string, left: number, top: number): string[] {
  const glyph = GLYPHS.get(char);
  if (glyph === undefined) throw new Error(`no glyph for ${char}`);
  const cells: string[] = [];
  for (let row = 0; row < CAP_ROWS; row++) {
    for (let col = 0; col < glyph.width; col++) {
      if (glyph.rows[row]?.[col] === '#') cells.push(`${left + col},${top + row}`);
    }
  }
  return cells;
}

describe('meterPlan', () => {
  it('fills the first barCount bars from the left, for 0 to 5', () => {
    for (let n = 0; n <= 5; n++) {
      const plan = meterPlan(n, 50, 2);
      expect(plan.bars.map((b) => b.filled)).toEqual([0, 1, 2, 3, 4].map((i) => i < n));
      const barRects = plan.rects.filter((r) => r.part === 'bar');
      expect(barRects.filter((r) => r.colour === 'green')).toHaveLength(n);
      expect(barRects.filter((r) => r.colour === 'dimGreen')).toHaveLength(4 * (5 - n));
    }
  });

  it('draws a filled bar as one green box and an empty bar as a one-scale-pixel outline', () => {
    const s = 3;
    const plan = meterPlan(1, 50, s);
    const [first, second] = plan.bars;
    if (first === undefined || second === undefined) throw new Error('missing bars');
    const bars = plan.rects.filter((r) => r.part === 'bar');
    const box = bars[0];
    if (box === undefined) throw new Error('missing bar rect');
    expect([box.x, box.y, box.width, box.height, box.colour]).toEqual([
      first.x,
      first.y,
      first.width,
      first.height,
      'green',
    ]);
    const outline = bars.slice(1, 5);
    expect(outline.every((r) => r.colour === 'dimGreen')).toBe(true);
    expect(outline.every((r) => Math.min(r.width, r.height) === s)).toBe(true);
    const area = outline.reduce((sum, r) => sum + r.width * r.height, 0);
    const hollow = (second.width - 2 * s) * (second.height - 2 * s);
    expect(area).toBe(second.width * second.height - hollow);
  });

  it('has five bars of strictly rising height on one baseline, one gap apart', () => {
    const plan = meterPlan(3, 42, 2);
    expect(plan.bars).toHaveLength(5);
    for (let i = 1; i < plan.bars.length; i++) {
      const prev = plan.bars[i - 1];
      const bar = plan.bars[i];
      if (prev === undefined || bar === undefined) throw new Error('missing bar');
      expect(bar.height).toBeGreaterThan(prev.height);
      expect(bar.x - (prev.x + prev.width)).toBe(plan.scale);
    }
    for (const bar of plan.bars) expect(bar.y + bar.height).toBe(plan.height);
  });

  it('puts every rectangle on whole pixels inside a canvas of fixed size', () => {
    for (const s of SCALES) {
      for (const n of [0, 2, 5]) {
        for (const d of DISPLAYED) {
          const plan = meterPlan(n, d, s);
          expect(plan.width).toBe(METER_WIDTH_UNITS * s);
          expect(plan.height).toBe(METER_HEIGHT_UNITS * s);
          expectInside(plan);
        }
      }
    }
  });

  it('draws the digits of 42 from GLYPHS 4 and 2, each font pixel a scale square', () => {
    const s = 2;
    const plan = meterPlan(3, 42, s);
    const digits = plan.rects.filter((r) => r.part === 'digit');
    expect(digits.every((r) => r.width === s && r.height === s && r.colour === 'green')).toBe(
      true,
    );
    const drawn = digits.map((r) => `${r.x / s},${r.y / s}`).sort();
    const four = GLYPHS.get('4');
    if (four === undefined) throw new Error('no glyph for 4');
    const expected = [
      ...glyphCells('4', METER_DIGITS_LEFT, METER_DIGITS_TOP),
      ...glyphCells('2', METER_DIGITS_LEFT + four.width + 1, METER_DIGITS_TOP),
    ].sort();
    expect(drawn).toEqual(expected);
  });

  it('writes the Displayed_Signal, so 79.6 is drawn as 79', () => {
    const digits = (d: number): string[] =>
      meterPlan(4, d, 1)
        .rects.filter((r) => r.part === 'digit')
        .map((r) => `${r.x},${r.y}`)
        .sort();
    expect(digits(79.6)).toEqual(digits(79));
  });

  it('clamps a barCount outside 0..5, a fraction or NaN without throwing', () => {
    const filled = (n: number): number => meterPlan(n, 50, 2).bars.filter((b) => b.filled).length;
    expect(filled(-3)).toBe(0);
    expect(filled(7)).toBe(5);
    expect(filled(2.7)).toBe(2);
    expect(filled(Number.NaN)).toBe(0);
    expect(filled(Number.POSITIVE_INFINITY)).toBe(0);
    expect(filledBarCount(Number.NEGATIVE_INFINITY)).toBe(0);
    expect(() => meterPlan(Number.NaN, Number.NaN, Number.NaN)).not.toThrow();
    expectInside(meterPlan(Number.NaN, Number.NaN, Number.NaN));
  });

  it('sanitises the scale to a whole number of at least 1', () => {
    expect(meterPlan(5, 100, 0).scale).toBe(1);
    expect(meterPlan(5, 100, 2.9).scale).toBe(2);
    expect(meterPlan(5, 100, Number.NaN).scale).toBe(1);
  });
});

describe('titlePlan', () => {
  it('draws BAD RECEPTION from textBitmap, each font pixel a green scale square', () => {
    const s = 3;
    const plan = titlePlan(s);
    const bitmap = textBitmap(TITLE_TEXT);
    expect(TITLE_TEXT).toBe('BAD RECEPTION');
    expect(plan.width).toBe(bitmap.width * s);
    expect(plan.height).toBe(CAP_ROWS * s);
    expectInside(plan);
    expect(plan.rects.every((r) => r.width === s && r.height === s && r.colour === 'green')).toBe(
      true,
    );
    const lit: string[] = [];
    for (let row = 0; row < bitmap.height; row++) {
      for (let col = 0; col < bitmap.width; col++) {
        if (bitmap.bits[row * bitmap.width + col] === 1) lit.push(`${col},${row}`);
      }
    }
    expect(plan.rects.map((r) => `${r.x / s},${r.y / s}`).sort()).toEqual(lit.sort());
  });
});

describe('deviceScale', () => {
  it('puts one plan pixel on one device pixel', () => {
    expect(deviceScale(3, 1)).toBe(3);
    expect(deviceScale(3, 2)).toBe(6);
    expect(deviceScale(3, 1.5)).toBe(5);
    expect(deviceScale(3, Number.NaN)).toBe(3);
    expect(deviceScale(3, 0)).toBe(3);
    expect(deviceScale(0, 2)).toBe(2);
    expect(deviceScale(3, 1000)).toBe(32);
  });
});

interface Call {
  readonly op: 'clearRect' | 'fillRect';
  readonly args: readonly number[];
  readonly fill: string;
}

/** A stand-in canvas whose 2D context has only clearRect and fillRect, recording calls. */
function stubCanvas(ratio: number, withContext = true) {
  const calls: Call[] = [];
  let fill = '';
  const ctx = {
    get fillStyle(): string {
      return fill;
    },
    set fillStyle(value: string) {
      fill = value;
    },
    clearRect(...args: number[]): void {
      calls.push({ op: 'clearRect', args, fill });
    },
    fillRect(...args: number[]): void {
      calls.push({ op: 'fillRect', args, fill });
    },
  };
  const raw = {
    width: 300,
    height: 150,
    style: { width: '', height: '' },
    ownerDocument: { defaultView: { devicePixelRatio: ratio } },
    getContext: (kind: string) => (withContext && kind === '2d' ? ctx : null),
  };
  return { canvas: raw as unknown as HTMLCanvasElement, raw, calls };
}

describe('drawMeter and drawTitle', () => {
  it('draw the plan at device scale, cleared first, with fillRect only', () => {
    const { canvas, raw, calls } = stubCanvas(2);
    drawMeter(canvas, 3, 42);
    const plan = meterPlan(3, 42, 6);
    expect(raw.width).toBe(plan.width);
    expect(raw.height).toBe(plan.height);
    expect(raw.style.width).toBe(`${plan.width / 2}px`);
    expect(raw.style.height).toBe(`${plan.height / 2}px`);
    expect(calls[0]).toEqual({ op: 'clearRect', args: [0, 0, plan.width, plan.height], fill: '' });
    expect(calls.slice(1)).toEqual(
      plan.rects.map((r) => ({
        op: 'fillRect',
        args: [r.x, r.y, r.width, r.height],
        fill: cssColour(POPUP_PALETTE[r.colour]),
      })),
    );
  });

  it('draws the title the same way', () => {
    const { canvas, raw, calls } = stubCanvas(1);
    drawTitle(canvas);
    const plan = titlePlan(3);
    expect(raw.width).toBe(plan.width);
    expect(raw.style.height).toBe(`${plan.height}px`);
    expect(calls.filter((c) => c.op === 'fillRect')).toHaveLength(plan.rects.length);
  });

  it('do not throw without a 2D context', () => {
    const { canvas, calls } = stubCanvas(Number.NaN, false);
    expect(() => drawMeter(canvas, Number.NaN, Number.NaN)).not.toThrow();
    expect(() => drawTitle(canvas)).not.toThrow();
    expect(calls).toHaveLength(0);
  });
});
