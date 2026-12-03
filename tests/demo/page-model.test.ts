import { existsSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readingForSignal } from '../../src/content/shared/reading';
import {
  CANVAS_SOUND_NOTE,
  DRAIN_STATUS,
  HOLD_STATUS,
  IDLE_STATUS,
  REDUCED_MOTION_NOTE,
  REFILL_STATUS,
  STAGE_NAMES,
  pageModel,
  shownSignal,
  stageName,
  type PageState,
} from '../../src/demo/page-model';
import { PROPERTY_RUNS, signalArb } from './arbitraries';

const BASE: PageState = {
  demoSignal: 45,
  playback: null,
  calmSwitch: false,
  soundSwitch: false,
  reducedMotion: false,
  mode: 'both',
  picture: 'video',
};

function view(changes: Partial<PageState>): ReturnType<typeof pageModel> {
  return pageModel({ ...BASE, ...changes });
}

describe('shownSignal', () => {
  it('applies the Displayed_Signal rule after sanitising', () => {
    expect(shownSignal(45)).toBe(45);
    expect(shownSignal(45.9)).toBe(45);
    expect(shownSignal(0.4)).toBe(1);
    expect(shownSignal(0)).toBe(0);
    expect(Object.is(shownSignal(-0), 0)).toBe(true);
    expect(shownSignal(NaN)).toBe(100);
    expect(shownSignal(Infinity)).toBe(100);
    expect(shownSignal(-Infinity)).toBe(0);
    expect(shownSignal(150)).toBe(100);
  });
});

describe('stageName', () => {
  it('names the six stages as the popup does', () => {
    expect(STAGE_NAMES).toEqual(['Clear', 'Weak', 'Poor', 'Bad', 'Failing', 'Off-air']);
    expect(stageName(0)).toBe('Clear');
    expect(stageName(5)).toBe('Off-air');
  });
});

describe('pageModel', () => {
  it('shows Demo_Signal 45 as slider 45, Poor', () => {
    const v = view({ demoSignal: 45 });
    expect(v.sliderValue).toBe(45);
    expect(v.shownSignal).toBe(45);
    expect(v.stage).toBe(2);
    expect(v.stageName).toBe('Poor');
    expect(v.valueText).toBe('Signal 45 of 100, Poor');
    expect(v.announceText).toBe('Stage: Poor');
    expect(v.liveReading).toEqual(readingForSignal(45));
    expect(Object.isFrozen(v.liveReading)).toBe(true);
  });

  it('shows 0.4 as 1, Failing', () => {
    const v = view({ demoSignal: 0.4 });
    expect(v.sliderValue).toBe(1);
    expect(v.stageName).toBe('Failing');
    expect(v.valueText).toBe('Signal 1 of 100, Failing');
  });

  it('shows 0 as Off-air', () => {
    const v = view({ demoSignal: 0 });
    expect(v.sliderValue).toBe(0);
    expect(v.stageName).toBe('Off-air');
    expect(v.liveReading.stage).toBe(5);
  });

  it('shows NaN as 100, Clear', () => {
    const v = view({ demoSignal: NaN });
    expect(v.sliderValue).toBe(100);
    expect(v.stageName).toBe('Clear');
    expect(v.valueText).toBe('Signal 100 of 100, Clear');
  });

  it('gives the button label and status for each Playback phase', () => {
    expect(view({ playback: null })).toMatchObject({
      decayLabel: 'Watch it decay',
      playbackStatus: IDLE_STATUS,
    });
    expect(view({ playback: 'drain' })).toMatchObject({
      decayLabel: 'Stop',
      playbackStatus: DRAIN_STATUS,
    });
    expect(view({ playback: 'hold' })).toMatchObject({
      decayLabel: 'Stop',
      playbackStatus: HOLD_STATUS,
    });
    expect(view({ playback: 'refill' })).toMatchObject({
      decayLabel: 'Stop',
      playbackStatus: REFILL_STATUS,
    });
    expect(view({ playback: 'done' })).toMatchObject({
      decayLabel: 'Watch it decay',
      playbackStatus: IDLE_STATUS,
    });
    expect(DRAIN_STATUS).toBe('Draining as if you were scrolling a feed.');
    expect(HOLD_STATUS).toBe('No signal left.');
    expect(REFILL_STATUS).toBe('Refilling as if you had closed the feed.');
    expect(IDLE_STATUS).toBe('Drag the signal, or watch it decay.');
  });

  it('disables the Sound_Switch with no note while the picture is pending', () => {
    const v = view({ picture: 'pending', soundSwitch: true });
    expect(v.soundDisabled).toBe(true);
    expect(v.soundNote).toBeNull();
    expect(v.muteSound).toBe(true);
    expect(v.videoMuted).toBe(false);
  });

  it('disables the Sound_Switch with the canvas note for a canvas picture', () => {
    const v = view({ picture: 'canvas' });
    expect(v.soundDisabled).toBe(true);
    expect(v.soundNote).toBe(CANVAS_SOUND_NOTE);
    expect(CANVAS_SOUND_NOTE).toBe('Sound needs a browser that can stream a canvas.');
  });

  it('unmutes only for a video picture with the Sound_Switch on', () => {
    expect(view({ soundSwitch: true })).toMatchObject({
      muteSound: false,
      videoMuted: false,
      soundDisabled: false,
      soundNote: null,
    });
    expect(view({ soundSwitch: false })).toMatchObject({ muteSound: true, videoMuted: true });
  });

  it('hides the TV and the Sound_Switch in phone mode', () => {
    expect(view({ mode: 'phone' })).toMatchObject({
      showTv: false,
      showPhone: true,
      showSound: false,
    });
    expect(view({ mode: 'tv' })).toMatchObject({ showTv: true, showPhone: false, showSound: true });
    expect(view({ mode: 'both' })).toMatchObject({
      showTv: true,
      showPhone: true,
      showSound: true,
    });
  });

  it('sets the Calm_Flag and the reduced-motion note', () => {
    expect(view({ calmSwitch: true })).toMatchObject({ calm: true, reducedMotionNote: null });
    expect(view({ reducedMotion: true })).toMatchObject({
      calm: true,
      reducedMotionNote: REDUCED_MOTION_NOTE,
    });
    expect(view({})).toMatchObject({ calm: false, reducedMotionNote: null });
    expect(REDUCED_MOTION_NOTE).toBe(
      'Your device asks for reduced motion, so the effects stay calm.',
    );
  });

  it('does not mutate its input', () => {
    const state: PageState = Object.freeze({ ...BASE, demoSignal: 12.7 });
    pageModel(state);
    expect(state).toEqual({ ...BASE, demoSignal: 12.7 });
  });
});

const popupTextExists = existsSync(new URL('../../src/popup/text.ts', import.meta.url));

describe("the popup's Displayed_Signal rule", () => {
  it.skipIf(!popupTextExists)('gives the same number as shownSignal', async () => {
    const { displayedSignal } = await import('../../src/popup/text');
    fc.assert(
      fc.property(signalArb, (signal) => {
        expect(displayedSignal(signal)).toBe(shownSignal(signal));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
