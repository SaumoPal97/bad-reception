/**
 * The page controller: holds the try-it page's state (the Demo_Signal, the Playback and
 * its clock, the switches, the reduced-motion match, the Display_Mode and the Picture_Source
 * kind) and turns it into one PageView per animation frame.
 *
 * It reads no `location`, `matchMedia`, `crypto`, clock or timer: frame times come from the
 * frame loop, visibility from the `RenderEnv`, and everything else from `main.ts` through
 * the handlers. It touches the DOM only through the page writer and the Broadcast it is
 * given, so it runs in Node tests with fakes.
 */

import { announceStage, startStageAnnouncer, type StageAnnouncerState } from './announcer';
import type { RendererHandle, RenderEnv } from '../content/shared/renderer-types';
import { DEFAULT_CONFIG } from '../engine';
import { OPENING_SIGNAL, type PageOptions } from './options';
import { pageModel, type PageState, type PageView, type PictureKind } from './page-model';
import {
  playbackAt,
  startPlaybackClock,
  stepPlaybackClock,
  type PlaybackClock,
  type PlaybackPhase,
} from './playback';

/** What the controller writes to the page. */
export interface PageWriter {
  apply(view: PageView): void;
  announce(text: string): void;
}

/** What the controller needs from the Broadcast. */
export interface BroadcastPort {
  frame(nowMs: number, calm: boolean): void;
  setMuted(muted: boolean): void;
  kind(): PictureKind;
}

/** Everything the controller is built from. */
export interface ControllerInputs {
  /** The Page_Options, parsed once from the URL by `main.ts`. */
  readonly options: PageOptions;
  /** Whether `prefers-reduced-motion: reduce` matches at load. */
  readonly reducedMotion: boolean;
  readonly env: RenderEnv;
  readonly writer: PageWriter;
  /** The Broadcast, or null when the TV is not shown. */
  readonly broadcast: BroadcastPort | null;
  /** The renderer handles mounted so far. */
  readonly handles: () => readonly RendererHandle[];
  /** Asks the page frame loop for a frame (its `wake`). */
  readonly requestStep: () => void;
}

/** The running controller. */
export interface PageController {
  /** The PageView at a frame time: computed on the first call with that time, then cached. */
  viewFor(nowMs: number): PageView;
  /** One page frame: writes the view, announces, drives the Broadcast, wakes renderers. */
  step(nowMs: number): boolean;
  onSlider(value: number): void;
  onDecay(): void;
  onCalm(checked: boolean): void;
  onSound(checked: boolean): void;
  onReducedMotion(matches: boolean): void;
  /** The document became hidden: the next visible frame adds no Playback time. */
  onHidden(): void;
  /** The page's state now (a copy). */
  state(): PageState;
  /** The Playback_Clock's elapsed visible time. */
  clockMs(): number;
}

function isRunning(phase: PlaybackPhase | null): phase is 'drain' | 'hold' | 'refill' {
  return phase === 'drain' || phase === 'hold' || phase === 'refill';
}

/**
 * Builds the page controller.
 *
 * Invariants:
 * - the state starts at `{ demoSignal: options.signal ?? OPENING_SIGNAL, playback: null,
 *   calmSwitch: options.calm, soundSwitch: false, reducedMotion, mode: options.mode,
 *   picture }`, with `picture` from the Broadcast (`pending` without one), so the Calm_Flag
 *   is known before the first frame and a URL signal starts no Playback;
 * - `viewFor(t)` steps the Playback_Clock with `env.isVisible()` and builds `pageModel`
 *   only on the first call with a given `t` after any state change, and returns the same
 *   object to every later call with that `t`; while a Playback runs it sets the
 *   Demo_Signal to `playbackAt(DEFAULT_CONFIG, clock).signal`, and on `done` it ends the
 *   Playback with the Demo_Signal at 100;
 * - `step(t)` applies the view, feeds the Stage_Announcer, draws the Broadcast with the
 *   Calm_Flag and sets its mute, and wakes every renderer handle when the Live_Reading,
 *   the Calm_Flag or the mute setting differ from the previous step; it returns true while
 *   a Playback runs, a Broadcast exists (it animates, or repaints its still frame to keep
 *   the stream fed), the Stage_Announcer has not caught up, or the Picture_Source is
 *   pending;
 * - `onSlider` sets the Demo_Signal and ends any Playback; `onDecay` starts a Playback at
 *   100 with a fresh clock when none runs and otherwise ends it keeping the Demo_Signal;
 *   `onCalm`, `onSound` and `onReducedMotion` change only their own field, so the Playback
 *   carries on; every handler asks for a page frame;
 * - never throws for any numbers.
 */
export function createPageController(inputs: ControllerInputs): PageController {
  const { env, writer, broadcast } = inputs;
  let demoSignal = inputs.options.signal ?? OPENING_SIGNAL;
  let playback: PlaybackPhase | null = null;
  let calmSwitch = inputs.options.calm;
  let soundSwitch = false;
  let reducedMotion = inputs.reducedMotion;
  const mode = inputs.options.mode;
  let clock: PlaybackClock = startPlaybackClock();
  let announcer: StageAnnouncerState = startStageAnnouncer();

  let cachedAt: number | null = null;
  let cached: PageView | null = null;
  let previous: { readonly signal: number; readonly calm: boolean; readonly mute: boolean } | null =
    null;

  const picture = (): PictureKind => broadcast?.kind() ?? 'pending';

  const currentState = (): PageState => ({
    demoSignal,
    playback,
    calmSwitch,
    soundSwitch,
    reducedMotion,
    mode,
    picture: picture(),
  });

  const changed = (): void => {
    cachedAt = null;
    cached = null;
    inputs.requestStep();
  };

  const viewFor = (nowMs: number): PageView => {
    if (cached !== null && cachedAt === nowMs) return cached;
    if (isRunning(playback)) {
      clock = stepPlaybackClock(clock, nowMs, env.isVisible());
      const sample = playbackAt(DEFAULT_CONFIG, clock.elapsedMs);
      if (sample.phase === 'done') {
        playback = null;
        demoSignal = 100;
      } else {
        playback = sample.phase;
        demoSignal = sample.signal;
      }
    }
    const view = pageModel(currentState());
    cached = view;
    cachedAt = nowMs;
    return view;
  };

  return {
    viewFor,
    step(nowMs) {
      const view = viewFor(nowMs);
      writer.apply(view);

      const said = announceStage(announcer, view.announceText, nowMs);
      announcer = said.state;
      if (said.changed) writer.announce(said.state.text);

      if (broadcast !== null) {
        broadcast.frame(nowMs, view.calm);
        broadcast.setMuted(view.videoMuted);
      }

      const now = { signal: view.liveReading.signal, calm: view.calm, mute: view.muteSound };
      if (
        previous === null ||
        previous.signal !== now.signal ||
        previous.calm !== now.calm ||
        previous.mute !== now.mute
      ) {
        for (const handle of inputs.handles()) handle.wake();
      }
      previous = now;

      return (
        isRunning(playback) ||
        broadcast !== null ||
        announcer.text !== view.announceText ||
        (broadcast !== null && picture() === 'pending')
      );
    },
    onSlider(value) {
      demoSignal = value;
      playback = null;
      changed();
    },
    onDecay() {
      if (isRunning(playback)) {
        playback = null;
      } else {
        demoSignal = 100;
        playback = 'drain';
        clock = startPlaybackClock();
      }
      changed();
    },
    onCalm(checked) {
      calmSwitch = checked;
      changed();
    },
    onSound(checked) {
      soundSwitch = checked;
      changed();
    },
    onReducedMotion(matches) {
      reducedMotion = matches;
      changed();
    },
    onHidden() {
      clock = stepPlaybackClock(clock, Number.NaN, false);
    },
    state: currentState,
    clockMs: () => clock.elapsedMs,
  };
}
