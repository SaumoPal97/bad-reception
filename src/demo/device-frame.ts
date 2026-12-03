/**
 * `deviceFrame`: one Device's FrameInput at one animation frame, built from `modelFrame`
 * on that Device's Effects_Model and the Page_Model's view.
 *
 * Pure and total. Uses no DOM, timer, clock or random source, and defines no stage
 * threshold, Look_Function, Schedule, slew function or antenna rule of its own: the
 * Displayed_Reading, `showControl` and `idle` come only from `modelFrame`.
 */

import { modelFrame, type EffectsModel } from '../content/shared/effects-model';
import type { FrameInput } from '../content/shared/renderer-types';
import type { PageView } from './page-model';

/** What `deviceFrame` returns: the model to carry to the next frame and the frame's input. */
export interface DeviceFrame {
  readonly model: EffectsModel;
  readonly input: FrameInput;
}

/**
 * The FrameInput for one Device at one animation frame, and the model to carry on.
 *
 * Invariants:
 * - pure and total: never throws for any model, PageView and number (NaN and infinities
 *   included, as `modelFrame` handles them); reads no clock, storage, timer, DOM or
 *   Chrome API; never mutates its inputs;
 * - with `out = modelFrame(model, view.liveReading, nowMs)`, returns `model: out.model`
 *   and `input: { reading: out.reading, showControl: out.showControl, idle: out.idle,
 *   calm: view.calm, muteSound: view.muteSound }`;
 * - the only page input to the Effects_Model is `view.liveReading`, so two Devices given
 *   the same view at a frame receive the same Live_Reading, Calm_Flag and mute setting
 *   (Requirement 7.6, 12.4).
 */
export function deviceFrame(model: EffectsModel, view: PageView, nowMs: number): DeviceFrame {
  const out = modelFrame(model, view.liveReading, nowMs);
  return {
    model: out.model,
    input: {
      reading: out.reading,
      showControl: out.showControl,
      idle: out.idle,
      calm: view.calm,
      muteSound: view.muteSound,
    },
  };
}
