import { describe, expect, it } from 'vitest';
import {
  HOLD_MS,
  MAX_CLOCK_STEP_MS,
  playbackAt,
  playbackTimes,
  startPlaybackClock,
  stepPlaybackClock,
  type PlaybackClock,
  type PlaybackPhase,
} from '../../src/demo/playback';
import { DEFAULT_CONFIG, createConfig } from '../../src/engine/config';

/** Applies frame calls in order from a fresh clock. */
function run(frames: readonly (readonly [number, boolean])[]): PlaybackClock {
  let clock = startPlaybackClock();
  for (const [nowMs, visible] of frames) {
    clock = stepPlaybackClock(clock, nowMs, visible);
  }
  return clock;
}

describe('playbackTimes', () => {
  it('gives 25000, 33000 and 133000 ms for DEFAULT_CONFIG', () => {
    // Passive 4/min × 60 = 240/min, so 100 points take 25 000 ms; away 1/min × 60 = 60/min,
    // so 100 points take 100 000 ms; the hold adds 8000 ms.
    expect(playbackTimes(DEFAULT_CONFIG)).toEqual({
      drainMs: 25_000,
      holdEndMs: 33_000,
      totalMs: 133_000,
    });
    expect(HOLD_MS).toBe(8000);
    expect(MAX_CLOCK_STEP_MS).toBe(250);
  });

  it('gives an infinite Playback_Duration when the refill rate is 0', () => {
    const times = playbackTimes(createConfig({ awayRefillPerMinute: 0 }));
    expect(times.drainMs).toBe(25_000);
    expect(times.holdEndMs).toBe(33_000);
    expect(times.totalMs).toBe(Infinity);
  });
});

describe('playbackAt with DEFAULT_CONFIG', () => {
  const samples: [number, number, PlaybackPhase][] = [
    [0, 100, 'drain'],
    [12_500, 50, 'drain'],
    [25_000, 0, 'hold'],
    [32_999, 0, 'hold'],
    [33_000, 0, 'refill'],
    [83_000, 50, 'refill'],
    [133_000, 100, 'done'],
    [1e12, 100, 'done'],
    [Infinity, 100, 'done'],
    [-5, 100, 'drain'],
    [NaN, 100, 'drain'],
    [-Infinity, 100, 'drain'],
  ];

  it.each(samples)('at %d ms gives signal %d and phase %s', (clockMs, signal, phase) => {
    const sample = playbackAt(DEFAULT_CONFIG, clockMs);
    expect(sample.phase).toBe(phase);
    expect(sample.signal).toBeCloseTo(signal, 9);
  });

  it('gives exactly 0 at the end of the drain and 100 when done', () => {
    expect(playbackAt(DEFAULT_CONFIG, 25_000).signal).toBe(0);
    expect(playbackAt(DEFAULT_CONFIG, 133_000).signal).toBe(100);
  });

  it('never ends when the refill rate is 0, except at +Infinity', () => {
    const config = createConfig({ awayRefillPerMinute: 0 });
    expect(playbackAt(config, 1e15)).toEqual({ signal: 0, phase: 'refill' });
    expect(playbackAt(config, Infinity)).toEqual({ signal: 100, phase: 'done' });
  });
});

describe('stepPlaybackClock', () => {
  it('starts at 0 with no frame counted', () => {
    expect(startPlaybackClock()).toEqual({ elapsedMs: 0, lastFrameMs: null });
  });

  it('gives 16 ms for a fresh clock stepped to 16 and 32 ms, visible', () => {
    // A fresh clock reads 0; its first frame (16 ms) only records the time and the
    // second (32 ms) adds 16 ms.
    expect(run([[16, true], [32, true]])).toEqual({ elapsedMs: 16, lastFrameMs: 32 });
    // With a first frame at 0 ms, both later frames count.
    expect(run([[0, true], [16, true], [32, true]]).elapsedMs).toBe(32);
  });

  it('adds nothing for a hidden frame or the first visible frame after it', () => {
    const clock = run([
      [0, true],
      [16, true],
      [5000, false],
      [10_000, true],
    ]);
    expect(clock).toEqual({ elapsedMs: 16, lastFrameMs: 10_000 });
    expect(stepPlaybackClock(clock, 10_016, true).elapsedMs).toBe(32);
  });

  it('caps a 10 s gap at 250 ms', () => {
    expect(run([[0, true], [10_000, true]]).elapsedMs).toBe(250);
  });

  it('adds nothing for a backwards or non-finite time, and the frame after NaN adds nothing', () => {
    expect(run([[100, true], [50, true]])).toEqual({ elapsedMs: 0, lastFrameMs: 50 });
    expect(run([[100, true], [NaN, true]])).toEqual({ elapsedMs: 0, lastFrameMs: null });
    expect(run([[100, true], [NaN, true], [116, true]]).elapsedMs).toBe(0);
    expect(run([[100, true], [Infinity, true], [116, true]]).elapsedMs).toBe(0);
  });

  it('never mutates the clock it is given', () => {
    const clock: PlaybackClock = Object.freeze({ elapsedMs: 10, lastFrameMs: 100 });
    const next = stepPlaybackClock(clock, 116, true);
    expect(next).toEqual({ elapsedMs: 26, lastFrameMs: 116 });
    expect(clock).toEqual({ elapsedMs: 10, lastFrameMs: 100 });
  });
});
