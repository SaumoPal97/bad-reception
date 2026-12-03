/**
 * The Hiss: the faint noise of a TV losing its signal, generated in code with Web Audio.
 *
 * The graph is a 2-second looping AudioBuffer of white noise from `mulberry32(seed)`, a
 * band-pass filter at 3 kHz with Q 0.7 (the tinny hiss of a small TV speaker), a GainNode
 * and the context's destination. It is its own audio output: the video's audio path is
 * never touched (no `createMediaElementSource`), and the video is only read from, never
 * played, paused, muted or changed in volume (Requirement 18.1).
 *
 * No AudioContext exists until the first trusted `pointerdown` or `keydown` on the window
 * has been seen (a passive capture listener) and the gain target is above 0, so nothing is
 * created or resumed before the user has interacted with the page (Requirement 18.2). The
 * gain target is always `hissGain(…)` and is applied with `setTargetAtTime` at a 20 ms time
 * constant, each frame and on the video's `volumechange`, `play`, `pause` and `ended`
 * events (Requirements 18.3 to 18.5, 18.7, 18.8). While the document is hidden the target
 * is 0 and the context is suspended once the gain has settled (Requirement 18.6).
 *
 * Importing this module touches no global: `window` and Web Audio are reached only through
 * the video's own window inside `createHiss`, so the pure helpers run in plain Node tests.
 */

import { createDisposer, createErrorGuard, listen } from '../shared/dom';
import { hissGain } from '../shared/hiss-gain';
import { mulberry32 } from '../shared/noise';
import type { RenderEnv } from '../shared/renderer-types';

/** The noise loop's length, in seconds. */
export const HISS_BUFFER_SECONDS = 2;

/** The band-pass filter's centre frequency, in Hz. */
export const HISS_BAND_HZ = 3000;

/** The band-pass filter's Q: wide, so the noise stays broadband and only slightly band-limited. */
export const HISS_Q = 0.7;

/**
 * The `setTargetAtTime` time constant, in seconds. The gain covers 92 % of a change in
 * 50 ms and 95 % in 60 ms, so every change is a ramp and never a click (Requirement 18.8),
 * and an exponential approach never overshoots its target.
 */
export const HISS_TIME_CONSTANT_S = 0.02;

/**
 * How long the target must stay 0 before the context is suspended, in ms. That is 7.5
 * time constants, so the gain is below 0.1 % of where it was and the suspension is silent.
 */
export const HISS_SUSPEND_AFTER_MS = 150;

/** The longest noise loop, in sample frames: 2 seconds at 384 kHz. */
export const MAX_HISS_FRAMES = 768_000;

/**
 * Below this rise the gain is not rescheduled, so a slowly slewing reading does not add an
 * automation event every frame. A fall is always applied, so the scheduled target is never
 * above the current `hissGain` (the gain itself ramps down to a lower target over ~60 ms).
 */
const GAIN_RISE_EPSILON = 0.0005;

/** A handler for promises whose outcome does not matter. */
const ignore = (): void => undefined;

/**
 * The noise loop's length in sample frames for a context's sample rate.
 *
 * Invariants: pure and never throws; `round(HISS_BUFFER_SECONDS × sampleRate)` clamped to
 * 1..MAX_HISS_FRAMES; a sample rate that is not finite or not above 0 gives 1.
 */
export function hissBufferFrames(sampleRate: number): number {
  if (typeof sampleRate !== 'number' || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return 1;
  }
  return Math.min(MAX_HISS_FRAMES, Math.max(1, Math.round(HISS_BUFFER_SECONDS * sampleRate)));
}

/**
 * White-noise samples for the Hiss loop.
 *
 * Invariants: pure and never throws; reads no clock and no random source; the same `seed`
 * and `length` always give the same samples (`mulberry32(seed)`, each value `2r − 1`);
 * every sample is in [-1, 1]; the length is `length` floored and clamped to
 * 0..MAX_HISS_FRAMES, with a non-finite or non-positive `length` giving an empty array.
 */
export function noiseSamples(seed: number, length: number): Float32Array {
  const n =
    typeof length !== 'number' || !Number.isFinite(length) || length <= 0
      ? 0
      : Math.min(MAX_HISS_FRAMES, Math.floor(length));
  const out = new Float32Array(n);
  const next = mulberry32(seed);
  for (let i = 0; i < n; i += 1) out[i] = 2 * next() - 1;
  return out;
}

/** A running Hiss. Every method is quiet: none throws, logs or touches the video. */
export interface Hiss {
  /**
   * Sets the frame's `hissLevel` (TV_Look, 0..1) and the "Mute effects sound" setting and
   * applies the new gain target.
   */
  update(hissLevel: number, muteSound: boolean): void;
  /** Sets the level to 0, so the Hiss fades out and the context is suspended. */
  silence(): void;
  /** Removes every listener and timer and closes the audio output. Idempotent. */
  destroy(): void;
}

/** What the Hiss needs. */
export interface HissOptions {
  /** The Picture_Source. Only read: volume, muted, paused, ended and its events. */
  readonly video: HTMLVideoElement;
  /** The Seed for the noise loop. */
  readonly seed: number;
  /** Page visibility, from the renderer's environment. */
  readonly env: Pick<RenderEnv, 'isVisible' | 'onVisibilityChange'>;
}

/** The built audio graph. */
interface HissGraph {
  readonly ctx: AudioContext;
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

/**
 * Creates the Hiss for a video on the Player_Screen.
 *
 * Invariants:
 * - returns null, and adds nothing, when the video has no window or the window has no
 *   AudioContext; never throws;
 * - adds passive capture `pointerdown` and `keydown` listeners on the video's window, the
 *   video's `volumechange`, `play`, `pause` and `ended` listeners and one visibility
 *   listener, and nothing else; creates no AudioContext until a trusted (`isTrusted`)
 *   `pointerdown` or `keydown` has been seen and the gain target is above 0, and resumes a
 *   suspended context only after such an event and only while the page is visible
 *   (Requirement 18.2);
 * - the graph is buffer source → band-pass → gain → destination; the video's own audio is
 *   never routed, and the video is never played, paused, seeked, muted or changed in
 *   volume or rate (Requirement 18.1);
 * - the gain target is exactly `hissGain` of the last `hissLevel`, the video's volume,
 *   muted state, paused-or-ended state, the mute setting and visibility, so it is at most
 *   HISS_MAX × `hissLevel` × volume and 0 while muted, paused, ended, mute-set or hidden
 *   (Requirements 18.3 to 18.5); it is applied with `setTargetAtTime` at
 *   HISS_TIME_CONSTANT_S on every `update` and on each listened event, so a change lands
 *   at once and ramps over about 60 ms without overshoot (Requirements 18.7, 18.8);
 * - while the target is 0 (hidden, idle, muted, paused) the context is suspended
 *   HISS_SUSPEND_AFTER_MS after the gain was sent to 0 (Requirement 18.6);
 * - any failure, including the AudioContext or a node failing to build, tears the Hiss
 *   down quietly: listeners removed, context closed, no throw and no log; `destroy` is
 *   idempotent and closes the audio output (Requirement 11.6).
 */
export function createHiss(options: HissOptions): Hiss | null {
  try {
    return buildHiss(options);
  } catch {
    return null;
  }
}

function buildHiss(options: HissOptions): Hiss | null {
  const { video, seed, env } = options;
  const win = video.ownerDocument.defaultView;
  if (win === null || typeof win.AudioContext !== 'function') return null;

  let destroyed = false;
  let activated = false;
  let graph: HissGraph | null = null;
  let hissLevel = 0;
  let muteSound = false;
  /** The last target sent to the gain; the gain starts at 0. */
  let lastTarget = 0;
  let suspendTimer: number | null = null;
  let resuming = false;

  const disposer = createDisposer();
  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    disposer.dispose();
  };
  // A failure tears down only the Hiss, never the picture.
  const guard = createErrorGuard(destroy);

  const cancelSuspend = (): void => {
    if (suspendTimer === null) return;
    win.clearTimeout(suspendTimer);
    suspendTimer = null;
  };
  disposer.add(cancelSuspend);
  disposer.add(() => {
    const g = graph;
    graph = null;
    if (g === null) return;
    try {
      g.source.stop();
    } catch {
      // Already stopped.
    }
    g.gain.disconnect();
    void g.ctx.close().catch(ignore);
  });

  const target = (): number =>
    hissGain({
      hissLevel,
      volume: video.volume,
      muted: video.muted,
      paused: video.paused || video.ended,
      muteSetting: muteSound,
      visible: env.isVisible(),
    });

  const build = (): HissGraph => {
    const ctx = new win.AudioContext();
    try {
      const frames = hissBufferFrames(ctx.sampleRate);
      const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
      buffer.getChannelData(0).set(noiseSamples(seed, frames));
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = HISS_BAND_HZ;
      filter.Q.value = HISS_Q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      source.start();
      return { ctx, source, gain };
    } catch (error) {
      void ctx.close().catch(ignore);
      throw error;
    }
  };

  const resume = (ctx: AudioContext): void => {
    if (resuming) return;
    resuming = true;
    const settled = (): void => {
      resuming = false;
      // A target that fell to 0 while the resume was pending still gets its suspension. No
      // resume is retried from here, so a refused resume cannot loop.
      guard.run(() => {
        const g = graph;
        if (!destroyed && g !== null && lastTarget === 0) scheduleSuspend(g.ctx);
      });
    };
    ctx.resume().then(settled, settled);
  };

  const scheduleSuspend = (ctx: AudioContext): void => {
    if (suspendTimer !== null || ctx.state !== 'running') return;
    suspendTimer = win.setTimeout(
      guard.wrap(() => {
        suspendTimer = null;
        const g = graph;
        if (destroyed || g === null || lastTarget !== 0) return;
        if (g.ctx.state === 'running') void g.ctx.suspend().catch(ignore);
      }),
      HISS_SUSPEND_AFTER_MS,
    );
  };

  /** Sends the current target to the gain and creates, resumes or suspends the context. */
  function apply(): void {
    if (destroyed) return;
    const wanted = target();
    if (graph === null) {
      if (wanted <= 0 || !activated) return;
      graph = build();
    }
    const { ctx, gain } = graph;
    // Every fall is applied; a rise only past the epsilon, so the target never exceeds hissGain.
    if (wanted < lastTarget || wanted > lastTarget + GAIN_RISE_EPSILON) {
      gain.gain.setTargetAtTime(wanted, ctx.currentTime, HISS_TIME_CONSTANT_S);
      lastTarget = wanted;
    }
    if (wanted > 0) {
      cancelSuspend();
      if (ctx.state === 'suspended' && activated && env.isVisible()) resume(ctx);
    } else {
      scheduleSuspend(ctx);
    }
  }

  const onGesture = (event: Event): void => {
    if (!event.isTrusted) return;
    activated = true;
    apply();
  };

  const capture: AddEventListenerOptions = { passive: true, capture: true };
  disposer.add(listen(win, 'pointerdown', onGesture, guard, capture));
  disposer.add(listen(win, 'keydown', onGesture, guard, capture));
  for (const type of ['volumechange', 'play', 'pause', 'ended']) {
    disposer.add(listen(video, type, apply, guard));
  }
  disposer.add(env.onVisibilityChange(guard.wrap(apply)));

  return {
    update(level, mute) {
      guard.run(() => {
        hissLevel = level;
        muteSound = mute;
        apply();
      });
    },
    silence() {
      guard.run(() => {
        hissLevel = 0;
        apply();
      });
    },
    destroy,
  };
}
