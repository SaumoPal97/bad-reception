import { describe, expect, it } from 'vitest';
import { HISS_MAX, hissGain, type HissInput } from '../../../src/content/shared/hiss-gain';

/** A playing, audible, visible video at full hiss level and half volume. */
const PLAYING: HissInput = {
  hissLevel: 1,
  volume: 0.5,
  muted: false,
  paused: false,
  muteSetting: false,
  visible: true,
};

describe('hissGain', () => {
  it('has a maximum of 0.3', () => {
    expect(HISS_MAX).toBe(0.3);
  });

  it('gives 0.15 at full hiss level and volume 0.5', () => {
    expect(hissGain(PLAYING)).toBeCloseTo(0.15);
  });

  it('gives 0 while the video is paused', () => {
    expect(hissGain({ ...PLAYING, paused: true })).toBe(0);
  });
});
