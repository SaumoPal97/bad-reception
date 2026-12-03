import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { calmFlag } from '../../src/content/shared/calm';
import {
  modelFrame,
  modelUse,
  startModel,
  type EffectsModel,
} from '../../src/content/shared/effects-model';
import { hissGain } from '../../src/content/shared/hiss-gain';
import { readingForSignal } from '../../src/content/shared/reading';
import { stageForSignal } from '../../src/content/shared/stages';
import { deviceFrame } from '../../src/demo/device-frame';
import { STAGE_NAMES, pageModel, shownSignal } from '../../src/demo/page-model';
import { sanitiseSignal } from '../../src/engine';
import { PROPERTY_RUNS, anySignalArb, pageStateArb } from './arbitraries';

/** The Shown_Signal rule, written out: 0 at 0, 1 above 0 and below 1, otherwise the floor. */
function expectedShown(demoSignal: number): number {
  const sanitised = sanitiseSignal(demoSignal);
  if (sanitised === 0) return 0;
  if (sanitised < 1) return 1;
  return Math.floor(sanitised);
}

/** Any frame or use time: realistic, large, negative, NaN, ±Infinity and any double. */
const timeArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 4, arbitrary: fc.double({ min: 0, max: 600_000, noNaN: true }) },
  { weight: 1, arbitrary: fc.double({ min: -1e9, max: 1e12, noNaN: true }) },
  { weight: 1, arbitrary: fc.constantFrom(0, -0, NaN, Infinity, -Infinity) },
  { weight: 1, arbitrary: fc.double() },
);

/** One step applied to an Effects_Model: a control use, or a frame at some live signal. */
type ModelStep =
  | { readonly kind: 'use'; readonly atMs: number }
  | { readonly kind: 'frame'; readonly atMs: number; readonly signal: number };

const modelStepArb: fc.Arbitrary<ModelStep> = fc.oneof(
  timeArb.map((atMs): ModelStep => ({ kind: 'use', atMs })),
  fc
    .record({ atMs: timeArb, signal: anySignalArb })
    .map(({ atMs, signal }): ModelStep => ({ kind: 'frame', atMs, signal })),
);

/** An Effects_Model after generated uses and frames, starting from `startModel()`. */
const usedModelArb: fc.Arbitrary<EffectsModel> = fc
  .array(modelStepArb, { maxLength: 20 })
  .map((steps) =>
    steps.reduce<EffectsModel>(
      (model, step) =>
        step.kind === 'use'
          ? modelUse(model, step.atMs)
          : modelFrame(model, readingForSignal(step.signal), step.atMs).model,
      startModel(),
    ),
  );

/** The Broadcast_Video's fixed volume. */
const BROADCAST_VOLUME = 0.5;

/** Any TV_Look hissLevel: inside 0..1, its ends, out of range, NaN, ±Infinity, any double. */
const hissLevelArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.constantFrom(0, 1, -0, -1, 2, NaN, Infinity, -Infinity),
  fc.double(),
);

/** Any muted, paused, mute-setting and visibility flags. */
const hissFlagsArb = fc.record({
  muted: fc.boolean(),
  paused: fc.boolean(),
  muteSetting: fc.boolean(),
  visible: fc.boolean(),
});

describe('Page_Model properties', () => {
  // Feature: try-it-page, Property 6: The slider, the stage name and both renderers' reading always agree
  // **Validates: Requirements 7.3, 7.4, 7.5, 7.6, 7.7, 7.9, 12.4**
  it("Property 6: the slider, the stage name and both renderers' reading always agree", () => {
    fc.assert(
      fc.property(pageStateArb, usedModelArb, timeArb, (state, usedModel, nowMs) => {
        const view = pageModel(state);
        expect(pageModel(state)).toEqual(view);

        const n = shownSignal(state.demoSignal);
        expect(n).toBe(expectedShown(state.demoSignal));
        expect(Number.isInteger(n)).toBe(true);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(100);
        expect(stageForSignal(n)).toBe(stageForSignal(sanitiseSignal(state.demoSignal)));

        expect(view.shownSignal).toBe(n);
        expect(view.sliderValue).toBe(n);
        expect(view.stage).toBe(stageForSignal(n));
        expect(view.stageName).toBe(STAGE_NAMES[view.stage]);
        expect(view.liveReading).toEqual(readingForSignal(n));
        expect(STAGE_NAMES[view.liveReading.stage]).toBe(view.stageName);
        expect(view.valueText).toBe(`Signal ${String(n)} of 100, ${view.stageName}`);

        // The TV and the phone each get modelFrame on their own model and the same Live_Reading.
        for (const model of [startModel(), usedModel]) {
          const frame = deviceFrame(model, view, nowMs);
          const expected = modelFrame(model, view.liveReading, nowMs);
          expect(frame.model).toEqual(expected.model);
          expect(frame.input).toEqual({
            reading: expected.reading,
            showControl: expected.showControl,
            idle: expected.idle,
            calm: view.calm,
            muteSound: view.muteSound,
          });
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 7: The Decay_Button and the Playback_Status follow the Playback
  // **Validates: Requirements 9.1, 9.5, 9.6, 9.7, 9.8**
  it('Property 7: the Decay_Button and the Playback_Status follow the Playback', () => {
    fc.assert(
      fc.property(pageStateArb, (state) => {
        const view = pageModel(state);
        const running =
          state.playback === 'drain' || state.playback === 'hold' || state.playback === 'refill';

        expect(view.decayLabel).toBe(running ? 'Stop' : 'Watch it decay');

        switch (state.playback) {
          case 'drain':
            expect(view.playbackStatus).toBe('Draining as if you were scrolling a feed.');
            break;
          case 'hold':
            expect(view.playbackStatus).toBe('No signal left.');
            break;
          case 'refill':
            expect(view.playbackStatus).toBe('Refilling as if you had closed the feed.');
            break;
          default:
            expect(view.playbackStatus).toBe('Drag the signal, or watch it decay.');
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 8: Calm, sound and Display_Mode settings are applied as stated
  // **Validates: Requirements 12.6, 14.4, 15.2, 15.5, 15.6, 15.7**
  it('Property 8: calm, sound and Display_Mode settings are applied as stated', () => {
    fc.assert(
      fc.property(pageStateArb, hissLevelArb, hissFlagsArb, (state, hissLevel, flags) => {
        const view = pageModel(state);

        expect(view.calm).toBe(calmFlag(state.reducedMotion, state.calmSwitch));
        expect(view.reducedMotionNote).toBe(
          state.reducedMotion
            ? 'Your device asks for reduced motion, so the effects stay calm.'
            : null,
        );

        expect(view.videoMuted).toBe(!state.soundSwitch);
        if (!state.soundSwitch || state.picture !== 'video') {
          expect(view.muteSound).toBe(true);
        }
        expect(view.soundDisabled).toBe(state.picture !== 'video');
        expect(view.soundNote).toBe(
          state.picture === 'canvas' ? 'Sound needs a browser that can stream a canvas.' : null,
        );

        expect(view.showTv).toBe(state.mode !== 'phone');
        expect(view.showPhone).toBe(state.mode !== 'tv');
        expect(view.showSound).toBe(view.showTv);

        // Any flags at the Broadcast_Video's volume: never above 0.15 of full scale.
        const anyGain = hissGain({ hissLevel, volume: BROADCAST_VOLUME, ...flags });
        expect(Number.isFinite(anyGain)).toBe(true);
        expect(anyGain).toBeGreaterThanOrEqual(0);
        expect(anyGain).toBeLessThanOrEqual(0.15);

        // The page passes videoMuted as the video's muted flag and muteSound as the
        // mute setting, so either being true silences the Hiss.
        const pageGain = hissGain({
          hissLevel,
          volume: BROADCAST_VOLUME,
          muted: view.videoMuted,
          paused: flags.paused,
          muteSetting: view.muteSound,
          visible: flags.visible,
        });
        if (view.muteSound || view.videoMuted) {
          expect(pageGain).toBe(0);
        }
        expect(pageGain).toBeLessThanOrEqual(0.15);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
