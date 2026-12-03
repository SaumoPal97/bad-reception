import { describe, expect, it } from 'vitest';
import { noiseFrame } from '../../../src/content/shared/noise';
import {
  NOISE_POOL_SIZE,
  createNoiseLayer,
  figureMaskFor,
  noiseCanvasSize,
  noisePick,
  toLightForm,
} from '../../../src/content/shared/noise-layer';
import { FIGURE_SLOT_MS } from '../../../src/content/shared/schedule';

interface Put {
  readonly data: Uint8ClampedArray;
  readonly dx: number;
  readonly dy: number;
}

/** A document whose only canvas records the image data made and put on it. */
function fakeCanvasDocument() {
  const puts: Put[] = [];
  let created = 0;
  const ctx = {
    createImageData(width: number, height: number) {
      created += 1;
      return { width, height, data: new Uint8ClampedArray(width * height * 4) };
    },
    putImageData(image: { readonly data: Uint8ClampedArray }, dx: number, dy: number) {
      puts.push({ data: image.data, dx, dy });
    },
  };
  const canvas = { className: '', width: 0, height: 0, getContext: () => ctx };
  const doc = { createElement: () => canvas } as unknown as Document;
  return { doc, canvas, puts, created: () => created };
}

describe('noiseCanvasSize', () => {
  it('is a quarter of the Screen width, capped at 320 × 180, keeping the aspect ratio', () => {
    expect(noiseCanvasSize(1920, 1080)).toEqual({ width: 320, height: 180 });
    expect(noiseCanvasSize(640, 360)).toEqual({ width: 160, height: 90 });
    expect(noiseCanvasSize(400, 711)).toEqual({ width: 100, height: 178 });
    expect(noiseCanvasSize(600, 1200)).toEqual({ width: 90, height: 180 });
  });

  it('is empty for unusable sizes', () => {
    expect(noiseCanvasSize(0, 100)).toEqual({ width: 0, height: 0 });
    expect(noiseCanvasSize(100, -1)).toEqual({ width: 0, height: 0 });
    expect(noiseCanvasSize(Number.NaN, 100)).toEqual({ width: 0, height: 0 });
    expect(noiseCanvasSize(100, Number.POSITIVE_INFINITY)).toEqual({ width: 0, height: 0 });
  });
});

describe('noisePick and figureMaskFor', () => {
  it('picks a pool frame and an in-range offset, the same for the same arguments', () => {
    const size = { width: 160, height: 90 };
    for (let tick = 0; tick < 50; tick += 1) {
      const pick = noisePick(7, tick, size);
      expect(pick).toEqual(noisePick(7, tick, size));
      expect(pick.index).toBeGreaterThanOrEqual(0);
      expect(pick.index).toBeLessThan(NOISE_POOL_SIZE);
      expect(pick.dx).toBeLessThan(160);
      expect(pick.dy).toBeLessThan(90);
    }
    expect(noisePick(7, 3, { width: 0, height: 0 })).toMatchObject({ dx: 0, dy: 0 });
  });

  it('keeps the figure still within a slot and off-centre', () => {
    const a = figureMaskFor(11, FIGURE_SLOT_MS * 4 + 10);
    expect(figureMaskFor(11, FIGURE_SLOT_MS * 4 + 240)).toEqual(a);
    expect(a.cx < 0.34 || a.cx >= 0.66).toBe(true);
    expect(figureMaskFor(11, Number.NaN)).toEqual(figureMaskFor(11, 0));
  });
});

describe('createNoiseLayer', () => {
  it('draws a new frame at most 12 times per second at 120 frames per second', () => {
    const fake = fakeCanvasDocument();
    const layer = createNoiseLayer(fake.doc, 5, () => true);
    const drawTimes: number[] = [];
    for (let i = 0; i < 480; i += 1) {
      const t = 1000 + (i * 1000) / 120;
      const before = fake.puts.length;
      layer.drawSnow(t, 1280, 720, false);
      if (fake.puts.length > before) drawTimes.push(t);
    }
    expect(drawTimes.length).toBeGreaterThan(30);
    for (const start of drawTimes) {
      const inWindow = drawTimes.filter((t) => t >= start && t <= start + 1000);
      expect(inWindow.length).toBeLessThanOrEqual(12);
    }
    expect(fake.canvas.width).toBe(320);
    expect(fake.canvas.height).toBe(180);
  });

  it('generates at most one frame per animation frame and stops at a full pool', () => {
    const fake = fakeCanvasDocument();
    const layer = createNoiseLayer(fake.doc, 5, () => true);
    for (let i = 0; i < 100; i += 1) {
      const before = fake.created();
      layer.drawSnow(i * 16, 640, 360, false);
      expect(fake.created() - before).toBeLessThanOrEqual(1);
    }
    expect(fake.created()).toBe(NOISE_POOL_SIZE);
  });

  it('generates a fresh frame per tick while the figure shows', () => {
    const fake = fakeCanvasDocument();
    const layer = createNoiseLayer(fake.doc, 5, () => true);
    for (let i = 0; i < 100; i += 1) layer.drawSnow(i * 16, 640, 360, false);
    const before = fake.created();
    layer.drawSnow(2000, 640, 360, true);
    layer.drawSnow(2100, 640, 360, true);
    expect(fake.created() - before).toBe(2);
  });

  it('generates and draws nothing while hidden', () => {
    const fake = fakeCanvasDocument();
    const layer = createNoiseLayer(fake.doc, 5, () => false);
    for (let i = 0; i < 20; i += 1) {
      layer.drawSnow(i * 100, 640, 360, true);
      layer.drawGrain(i * 100, 640, 360);
    }
    expect(fake.created()).toBe(0);
    expect(fake.puts).toHaveLength(0);
  });

  it('draws the calm grain once, as the fixed grain frame', () => {
    const fake = fakeCanvasDocument();
    const layer = createNoiseLayer(fake.doc, 9, () => true);
    for (let i = 0; i < 30; i += 1) layer.drawGrain(i * 100, 640, 360);
    expect(fake.puts).toHaveLength(1);
    const put = fake.puts[0];
    expect(put?.dx).toBe(0);
    expect(put?.dy).toBe(0);
    expect(put?.data).toEqual(noiseFrame(9, 0, 160, 90, null).data);
  });
});

describe('the light form', () => {
  it('turns each grey into white at that grey as alpha', () => {
    const data = new Uint8ClampedArray([56, 56, 56, 255, 150, 150, 150, 255]);
    toLightForm(data);
    expect(Array.from(data)).toEqual([255, 255, 255, 56, 255, 255, 255, 150]);
  });

  it('puts the light form of the same frames in light mode', () => {
    const fake = fakeCanvasDocument();
    const layer = createNoiseLayer(fake.doc, 9, () => true, 'light');
    layer.drawGrain(0, 640, 360);
    const expected = new Uint8ClampedArray(noiseFrame(9, 0, 160, 90, null).data);
    toLightForm(expected);
    expect(fake.puts[0]?.data).toEqual(expected);
  });
});
