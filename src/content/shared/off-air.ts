/**
 * The Device's decisions, as pure functions (device-frame Requirements 2.3, 3.2, 6 to 8):
 * whether the page is Blocked, what the frame shows, which events the Input_Filter stops,
 * and which media elements to pause and resume. No DOM, clock, storage or Chrome API; the
 * Device in `device.ts` only applies what these return.
 */

import type { AntennaPhase } from './antenna-controller';
import type { SignalReading } from './reading';

/** The power lamp's brightness at signal 0: a dim glow, never fully dark. */
export const LAMP_MIN = 0.15;

/**
 * The TV_Cabinet's power lamp brightness for a signal.
 *
 * Invariants: pure and total; the signal is clamped to 0..100 with NaN as 100; the result
 * is `LAMP_MIN + (1 − LAMP_MIN) × signal / 100`, so it lies in [LAMP_MIN, 1], is 1 at
 * full signal, and never rises as the signal falls.
 */
export function lampLevel(signal: number): number {
  const s = Number.isNaN(signal) ? 100 : Math.min(100, Math.max(0, signal));
  return Math.min(1, LAMP_MIN + ((1 - LAMP_MIN) * s) / 100);
}

/**
 * Whether the page is Blocked (Requirement 6.1).
 *
 * Invariants: pure and total; true exactly when `blockEnabled` is true, the phase is not
 * `burst` and the Displayed_Signal is exactly 0 (−0 counts as 0; NaN and every other
 * value do not). Calm mode is not an input, so it blocks exactly as normal mode does.
 */
export function isBlocked(displayed: number, phase: AntennaPhase, blockEnabled: boolean): boolean {
  return blockEnabled && phase !== 'burst' && displayed === 0;
}

/** What the Device draws from at one frame or reading. */
export interface DeviceInput {
  /** The Displayed_Reading. */
  readonly reading: SignalReading;
  readonly phase: AntennaPhase;
  /** `modelFrame`'s `showControl`: whether a use of a control would count. */
  readonly showControl: boolean;
  /** The `offAirBlock` Device option. */
  readonly blockEnabled: boolean;
}

/** What the Device shows. */
export interface DeviceView {
  /** The frame is drawn at every signal (Requirement 4.1). */
  readonly frame: true;
  readonly blocked: boolean;
  /** The Off_Air_Cover's opacity: 1 while Blocked, else 0 (not attached). */
  readonly coverOpacity: 0 | 1;
  /** The TV power lamp, from `lampLevel`. */
  readonly lamp: number;
  /** The Handset's reception bars, 0 to 5. */
  readonly bars: number;
  /** Whether a use of the Antenna_Control or Raise_Phone_Control counts. */
  readonly controlUsable: boolean;
}

/**
 * The Device's view of one input.
 *
 * Invariants: pure and total; `frame` is always true; `blocked` is `isBlocked(reading
 * signal, phase, blockEnabled)`; `coverOpacity` is 1 exactly when blocked; `lamp` is
 * `lampLevel(reading.signal)`; `bars` is `5 − reading.stage` clamped to 0..5 (stage NaN
 * gives 5); `controlUsable` is `showControl`.
 */
export function deviceView(input: DeviceInput): DeviceView {
  const blocked = isBlocked(input.reading.signal, input.phase, input.blockEnabled);
  const stage = Number.isFinite(input.reading.stage) ? input.reading.stage : 0;
  return {
    frame: true,
    blocked,
    coverOpacity: blocked ? 1 : 0,
    lamp: lampLevel(input.reading.signal),
    bars: Math.min(5, Math.max(0, 5 - stage)),
    controlUsable: input.showControl,
  };
}

/** The event types the Input_Filter listens to on the window while Blocked. */
export const FILTERED_EVENTS: readonly string[] = Object.freeze([
  'pointerdown',
  'pointerup',
  'pointermove',
  'pointercancel',
  'mousedown',
  'mouseup',
  'mousemove',
  'click',
  'dblclick',
  'auxclick',
  'contextmenu',
  'touchstart',
  'touchmove',
  'touchend',
  'wheel',
  'keydown',
  'keyup',
  'keypress',
]);

const PREVENTED_EVENTS: ReadonlySet<string> = new Set([
  'wheel',
  'touchmove',
  'mousedown',
  'click',
  'dblclick',
  'auxclick',
]);

/**
 * Whether the Input_Filter stops an event (Requirement 7.1, 7.4).
 *
 * Invariants: pure and total; true exactly when the page is Blocked and the event does not
 * come from an Own_Control, so nothing is stopped while not Blocked and our controls always
 * get their events.
 */
export function swallowsEvent(blocked: boolean, fromOwnControl: boolean): boolean {
  return blocked && !fromOwnControl;
}

/**
 * Whether a stopped non-key event also has its default prevented (Requirement 7.2).
 *
 * Invariants: pure and total; true exactly for `wheel`, `touchmove`, `mousedown`, `click`,
 * `dblclick` and `auxclick`, so scrolling, focusing and activating the page do nothing
 * while `contextmenu` (the browser's menu) keeps its default.
 */
export function preventsEvent(type: string): boolean {
  return PREVENTED_EVENTS.has(type);
}

/** The parts of a key event the Input_Filter looks at. */
export interface KeyFacts {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
}

/**
 * Whether a stopped key event also has its default prevented (Requirement 7.2).
 *
 * Invariants: pure and total; false whenever Ctrl, Alt or Meta is held (browser shortcuts)
 * and for `Tab`, `Escape` and `F1` to `F24` (moving focus to our controls, leaving
 * fullscreen, browser keys); true for every other key, so Enter, Space, arrows, paging
 * keys, Backspace and typed characters do nothing on the page.
 */
export function preventsKey(facts: KeyFacts): boolean {
  if (facts.ctrlKey || facts.altKey || facts.metaKey) return false;
  const key = facts.key;
  if (key === 'Tab' || key === 'Escape') return false;
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(key)) return false;
  return true;
}

/** The parts of a media element the pause and resume plans look at. */
export interface MediaFacts {
  readonly paused: boolean;
  readonly ended: boolean;
}

/**
 * Whether a media element is playing.
 *
 * Invariants: pure and total; true exactly when it is neither paused nor ended.
 */
export function isPlaying(facts: MediaFacts): boolean {
  return !facts.paused && !facts.ended;
}

/** What `planPause` returns. */
export interface PausePlan<T> {
  /** The elements to pause now, each once, in document order. */
  readonly pause: readonly T[];
  /** The Pause_Ledger after this step: every element we have paused in this block, once. */
  readonly ledger: readonly T[];
}

/**
 * Which media elements to pause while Blocked (Requirement 8.1, 8.2).
 *
 * Invariants: pure and total; never mutates its inputs; `pause` holds exactly the playing
 * entries, each element once (the first time it appears), so an element that is paused or
 * ended is never paused by us; `ledger` is the old ledger with each newly paused element
 * appended once, so no element is in it twice.
 */
export function planPause<T>(
  media: readonly (readonly [T, MediaFacts])[],
  ledger: readonly T[],
): PausePlan<T> {
  const pause: T[] = [];
  const seen = new Set<T>();
  const next: T[] = [];
  const inLedger = new Set<T>();
  for (const item of ledger) {
    if (inLedger.has(item)) continue;
    inLedger.add(item);
    next.push(item);
  }
  for (const [item, facts] of media) {
    if (seen.has(item) || !isPlaying(facts)) continue;
    seen.add(item);
    pause.push(item);
    if (!inLedger.has(item)) {
      inLedger.add(item);
      next.push(item);
    }
  }
  return { pause, ledger: next };
}

/**
 * Which media elements to resume when the block lifts (Requirement 8.3).
 *
 * Invariants: pure and total; never mutates its input; returns only elements of the
 * ledger, each once, in ledger order, and only those whose facts are not null (still in
 * the document), paused and not ended; an element we never paused is never returned.
 */
export function planResume<T>(
  ledger: readonly T[],
  factsOf: (item: T) => MediaFacts | null,
): readonly T[] {
  const out: T[] = [];
  const seen = new Set<T>();
  for (const item of ledger) {
    if (seen.has(item)) continue;
    seen.add(item);
    const facts = factsOf(item);
    if (facts !== null && facts.paused && !facts.ended) out.push(item);
  }
  return out;
}
