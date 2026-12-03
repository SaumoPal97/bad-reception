/**
 * The Page_Model: everything the try-it page writes, as a pure function of the page's
 * state.
 *
 * Pure and total. Uses no DOM, timer, clock or random source. Stages come only from
 * `stageForSignal`, readings only from `readingForSignal` and the Calm_Flag only from
 * `calmFlag`; this module defines no stage threshold of its own.
 */

import { calmFlag } from '../content/shared/calm';
import { readingForSignal, type SignalReading } from '../content/shared/reading';
import { stageForSignal, type Stage } from '../content/shared/stages';
import { sanitiseSignal } from '../engine';
import type { DisplayMode } from './options';
import type { PlaybackPhase } from './playback';

/**
 * The Stage_Names, as the popup spec names them, for stages 0..5.
 *
 * Invariant: index n is the name of stage n; six distinct names.
 */
export const STAGE_NAMES = ['Clear', 'Weak', 'Poor', 'Bad', 'Failing', 'Off-air'] as const;

/**
 * Playback_Status while the Playback is in the Drain_Phase (Requirement 9.5).
 *
 * Invariant: fixed text.
 */
export const DRAIN_STATUS = 'Draining as if you were scrolling a feed.';

/**
 * Playback_Status while the Playback is in the Hold_Phase (Requirement 9.6).
 *
 * Invariant: fixed text.
 */
export const HOLD_STATUS = 'No signal left.';

/**
 * Playback_Status while the Playback is in the Refill_Phase (Requirement 9.7).
 *
 * Invariant: fixed text.
 */
export const REFILL_STATUS = 'Refilling as if you had closed the feed.';

/**
 * Playback_Status while no Playback runs, including after it is done (Requirement 9.8).
 *
 * Invariant: fixed text.
 */
export const IDLE_STATUS = 'Drag the signal, or watch it decay.';

/**
 * The note under the Calm_Switch while reduced motion is requested (Requirement 14.4).
 *
 * Invariant: fixed text.
 */
export const REDUCED_MOTION_NOTE = 'Your device asks for reduced motion, so the effects stay calm.';

/**
 * The note under the Sound_Switch while the Picture_Source is the Broadcast_Canvas
 * (Requirement 15.6).
 *
 * Invariant: fixed text.
 */
export const CANVAS_SOUND_NOTE = 'Sound needs a browser that can stream a canvas.';

/** The TV's Picture_Source: not chosen yet, the Broadcast_Video, or the Broadcast_Canvas. */
export type PictureKind = 'pending' | 'video' | 'canvas';

/** Everything the page's view depends on. Plain data. */
export interface PageState {
  /** Any number; sanitised by the model. */
  readonly demoSignal: number;
  /** null while no Playback runs. */
  readonly playback: PlaybackPhase | null;
  readonly calmSwitch: boolean;
  readonly soundSwitch: boolean;
  /** Whether `prefers-reduced-motion: reduce` matches. */
  readonly reducedMotion: boolean;
  readonly mode: DisplayMode;
  /** The TV's Picture_Source, once chosen. */
  readonly picture: PictureKind;
}

/** Everything the page writes. Plain data. */
export interface PageView {
  /** The Shown_Signal, an integer 0..100. */
  readonly shownSignal: number;
  /** Equal to shownSignal. */
  readonly sliderValue: number;
  /** "Signal N of 100, <Stage_Name>". */
  readonly valueText: string;
  /** stageForSignal(shownSignal). */
  readonly stage: Stage;
  /** STAGE_NAMES[stage]. */
  readonly stageName: string;
  /** "Stage: <Stage_Name>". */
  readonly announceText: string;
  /** readingForSignal(shownSignal), frozen. */
  readonly liveReading: SignalReading;
  /** calmFlag(reducedMotion, calmSwitch). */
  readonly calm: boolean;
  readonly reducedMotionNote: string | null;
  /** The renderers' FrameInput.muteSound. */
  readonly muteSound: boolean;
  /** The Broadcast_Video's muted property. */
  readonly videoMuted: boolean;
  readonly soundDisabled: boolean;
  readonly soundNote: string | null;
  readonly showTv: boolean;
  readonly showPhone: boolean;
  readonly showSound: boolean;
  readonly decayLabel: 'Watch it decay' | 'Stop';
  readonly playbackStatus: string;
}

/**
 * The Shown_Signal: the popup's Displayed_Signal rule applied to the Demo_Signal.
 *
 * Invariants: pure and total; the input is first sanitised with the engine's
 * `sanitiseSignal` (NaN as 100, clamped to 0..100); then 0 when it is exactly 0, 1 when
 * it is above 0 and below 1, otherwise Math.floor; the result is an integer 0..100
 * (never -0) whose stage equals stageForSignal of the sanitised input; a whole number
 * 0..100 is returned unchanged.
 */
export function shownSignal(demoSignal: number): number {
  const value = sanitiseSignal(demoSignal);
  if (value === 0) {
    return 0;
  }
  if (value < 1) {
    return 1;
  }
  return Math.floor(value);
}

/**
 * The Stage_Name of a stage.
 *
 * Invariants: pure and total over Stage; returns STAGE_NAMES[stage].
 */
export function stageName(stage: Stage): string {
  return STAGE_NAMES[stage];
}

/** The Playback_Status for a Playback phase, or null when no Playback runs. */
function playbackStatusFor(playback: PlaybackPhase | null): string {
  switch (playback) {
    case 'drain':
      return DRAIN_STATUS;
    case 'hold':
      return HOLD_STATUS;
    case 'refill':
      return REFILL_STATUS;
    default:
      return IDLE_STATUS;
  }
}

/** Whether a Playback phase means a Playback is running. */
function isRunning(playback: PlaybackPhase | null): boolean {
  return playback === 'drain' || playback === 'hold' || playback === 'refill';
}

/**
 * Builds the page's view (the Page_Model).
 *
 * Invariants:
 * - pure and total: never throws for any PageState, including NaN and infinite
 *   demoSignal; keeps no state; uses no DOM, timer, clock or random source; never
 *   mutates its input; every field is a plain string, finite number, boolean, null or a
 *   frozen SignalReading;
 * - shownSignal = sliderValue = shownSignal(state.demoSignal); stage =
 *   stageForSignal(shownSignal); stageName = STAGE_NAMES[stage]; liveReading =
 *   readingForSignal(shownSignal), so liveReading.stage = stage; valueText =
 *   `Signal ${shownSignal} of 100, ${stageName}`; announceText = `Stage: ${stageName}`;
 * - calm = calmFlag(reducedMotion, calmSwitch); reducedMotionNote is the reduced-motion
 *   sentence exactly when reducedMotion is true;
 * - videoMuted = !soundSwitch; muteSound = !soundSwitch || picture !== 'video';
 *   soundDisabled = picture !== 'video'; soundNote is the canvas sentence exactly when
 *   picture is 'canvas';
 * - showTv = mode !== 'phone'; showPhone = mode !== 'tv'; showSound = showTv;
 * - decayLabel is 'Stop' exactly when playback is drain, hold or refill; playbackStatus
 *   is the drain, hold or refill sentence for those phases and the idle sentence
 *   otherwise (playback null or done).
 */
export function pageModel(state: PageState): PageView {
  const shown = shownSignal(state.demoSignal);
  const stage = stageForSignal(shown);
  const name = stageName(stage);
  const showTv = state.mode !== 'phone';
  return {
    shownSignal: shown,
    sliderValue: shown,
    valueText: `Signal ${String(shown)} of 100, ${name}`,
    stage,
    stageName: name,
    announceText: `Stage: ${name}`,
    liveReading: Object.freeze({ ...readingForSignal(shown) }),
    calm: calmFlag(state.reducedMotion, state.calmSwitch),
    reducedMotionNote: state.reducedMotion ? REDUCED_MOTION_NOTE : null,
    muteSound: !state.soundSwitch || state.picture !== 'video',
    videoMuted: !state.soundSwitch,
    soundDisabled: state.picture !== 'video',
    soundNote: state.picture === 'canvas' ? CANVAS_SOUND_NOTE : null,
    showTv,
    showPhone: state.mode !== 'tv',
    showSound: showTv,
    decayLabel: isRunning(state.playback) ? 'Stop' : 'Watch it decay',
    playbackStatus: playbackStatusFor(state.playback),
  };
}
