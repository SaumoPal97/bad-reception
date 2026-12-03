import { describe, expect, it } from 'vitest';
import { PICTURE_MAX_WIDTH, pictureCanvasSize } from '../../../src/content/tv/picture';

describe('pictureCanvasSize', () => {
  it('caps a video at 640 wide and keeps its aspect ratio', () => {
    expect(PICTURE_MAX_WIDTH).toBe(640);
    expect(pictureCanvasSize(1920, 1080, 'video')).toEqual({ width: 640, height: 360 });
    expect(pictureCanvasSize(3840, 1600, 'video')).toEqual({ width: 640, height: 267 });
    expect(pictureCanvasSize(1080, 1920, 'video')).toEqual({ width: 640, height: 1138 });
  });

  it('never makes a video wider than the video itself', () => {
    expect(pictureCanvasSize(426, 240, 'video')).toEqual({ width: 426, height: 240 });
    expect(pictureCanvasSize(640, 480, 'video')).toEqual({ width: 640, height: 480 });
  });

  it('gives a height of at least 1 for a very wide video', () => {
    expect(pictureCanvasSize(5000, 1, 'video')).toEqual({ width: 640, height: 1 });
  });

  it('keeps a canvas source at its own size', () => {
    expect(pictureCanvasSize(960, 540, 'canvas')).toEqual({ width: 960, height: 540 });
    expect(pictureCanvasSize(320, 180, 'canvas')).toEqual({ width: 320, height: 180 });
  });

  it('gives 0 × 0 when the source has no size', () => {
    expect(pictureCanvasSize(0, 0, 'video')).toEqual({ width: 0, height: 0 });
    expect(pictureCanvasSize(1920, 0, 'video')).toEqual({ width: 0, height: 0 });
    expect(pictureCanvasSize(Number.NaN, 720, 'video')).toEqual({ width: 0, height: 0 });
    expect(pictureCanvasSize(Infinity, 720, 'canvas')).toEqual({ width: 0, height: 0 });
  });
});
