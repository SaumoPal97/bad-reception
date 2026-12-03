import { describe, expect, it } from 'vitest';
import {
  BROADCAST_MIN_INTERVAL_MS,
  PICTURE_WAIT_MS,
  STILL_REFRESH_MS,
  pictureKindAt,
  shouldDrawBroadcast,
} from '../../src/demo/draw-gate';

describe('shouldDrawBroadcast', () => {
  it('uses 1000 / 30 ms while animating and 1000 ms when calm', () => {
    expect(BROADCAST_MIN_INTERVAL_MS).toBe(1000 / 30);
    expect(STILL_REFRESH_MS).toBe(1000);
  });

  it('draws the first finite frame', () => {
    expect(shouldDrawBroadcast(null, 0, false)).toBe(true);
    expect(shouldDrawBroadcast(null, 1234.5, true)).toBe(true);
  });

  it('never draws a non-finite frame', () => {
    for (const now of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(shouldDrawBroadcast(null, now, false)).toBe(false);
      expect(shouldDrawBroadcast(0, now, true)).toBe(false);
    }
  });

  it('skips a frame 33 ms after a draw and draws one at 1000 / 30 ms', () => {
    expect(shouldDrawBroadcast(0, 33, false)).toBe(false);
    expect(shouldDrawBroadcast(0, 1000 / 30, false)).toBe(true);
  });

  it('in calm mode skips 999 ms after a draw and draws at 1000 ms', () => {
    expect(shouldDrawBroadcast(0, 999, true)).toBe(false);
    expect(shouldDrawBroadcast(0, 1000, true)).toBe(true);
  });

  it('never draws a repeated or backwards frame', () => {
    expect(shouldDrawBroadcast(500, 500, false)).toBe(false);
    expect(shouldDrawBroadcast(500, 100, false)).toBe(false);
  });
});

describe('pictureKindAt', () => {
  it('waits 2000 ms for the video', () => {
    expect(PICTURE_WAIT_MS).toBe(2000);
  });

  it('gives canvas for a failed capture', () => {
    expect(pictureKindAt({ captureOk: false, playing: false, readyState: 0, waitedMs: 0 })).toBe(
      'canvas',
    );
  });

  it('gives pending at 1999 ms and canvas at 2000 ms with no playing', () => {
    expect(
      pictureKindAt({ captureOk: true, playing: false, readyState: 0, waitedMs: 1999 }),
    ).toBe('pending');
    expect(
      pictureKindAt({ captureOk: true, playing: false, readyState: 0, waitedMs: 2000 }),
    ).toBe('canvas');
  });

  it('gives video for playing with readyState 2, and pending below it', () => {
    expect(pictureKindAt({ captureOk: true, playing: true, readyState: 2, waitedMs: 100 })).toBe(
      'video',
    );
    expect(pictureKindAt({ captureOk: true, playing: true, readyState: 1, waitedMs: 100 })).toBe(
      'pending',
    );
  });
});
