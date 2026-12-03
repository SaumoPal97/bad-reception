import { freshState, repairState, type StoredState } from '../../engine';
import type { Classification } from '../../intent';
import type { Platform } from '../../platform';
import type { Cancel, PageEnv } from './page';
import { buildReading, type SignalReading } from './reading';

/** How often the reading is recomputed while the document is visible. */
export const READING_INTERVAL_MS = 250;

/** The storage key holding the Stored_State. */
const STATE_KEY = 'state';

/** The settings the effects read. */
export interface EffectSettings {
  readonly calmEffects: boolean;
  readonly muteEffectsSound: boolean;
}

/** Called with each recomputed reading. */
export type ReadingListener = (reading: SignalReading) => void;

/** What the Effects_Hook receives: the live reading, the page's Classification and the settings. */
export interface ReadingSource {
  /** The latest Signal_Reading. */
  current(): SignalReading;
  /** The page's current Classification. */
  classification(): Classification;
  /** The `calmEffects` and `muteEffectsSound` settings of the last read Stored_State. */
  settings(): EffectSettings;
  /** Registers `listener` for recomputed readings; the returned function unregisters it. */
  subscribe(listener: ReadingListener): () => void;
}

/** A started Reading_Source, which its owner can stop. */
export interface RunningReadingSource extends ReadingSource {
  /** Stops the timer and listeners and drops every subscriber. Idempotent. */
  stop(): void;
}

/**
 * Starts the Reading_Source for a content script.
 *
 * `classification` is a getter, not a value, because the reporter's
 * Classification changes on every in-page navigation; `classification()` on
 * the source calls it each time, so the hook always sees the current one.
 *
 * Invariants:
 * - reads `state` from `platform.storage` once on start and again on every
 *   `onChanged` that lists `state` in the `local` area; changes to other keys
 *   or areas are ignored; every value read goes through `repairState` with the
 *   clock reading at arrival, so a missing or junk value gives the fresh state;
 * - until the first read resolves, the last read state is `freshState` at the
 *   start clock reading, so `current()` is signal 100, stage 0 and
 *   `settings()` has both flags false;
 * - when reads overlap, a read's result is applied only if no later-issued
 *   read has already been applied, so an older value never replaces a newer
 *   one; a read that rejects is dropped with no unhandled rejection, keeping
 *   the last state;
 * - `current()` is always `buildReading(lastState, t)` for the clock reading
 *   `t` of the last recompute, taken from `platform.clock` only;
 * - while `page.isVisible()`, the reading is recomputed and subscribers are
 *   notified every READING_INTERVAL_MS; while hidden there is no timer, and on
 *   becoming visible it recomputes and notifies once at once, then restarts
 *   the timer; a newly read state is recomputed at once, and subscribers are
 *   told only while visible;
 * - each `subscribe` call is its own subscription, even for the same
 *   function; its unsubscribe is idempotent; subscribers are called in
 *   subscription order with a snapshot taken before the first call;
 * - after `stop()`, no timer or page listener remains, no subscriber is called
 *   again, and later storage changes are ignored (the storage adapter has no
 *   way to remove its listener, so the listener checks a flag);
 * - touches no DOM, `window`, timer or clock global; the page and the clock
 *   come in as arguments.
 */
export function startReadingSource(
  platform: Platform,
  page: PageEnv,
  classification: () => Classification,
): RunningReadingSource {
  const startMs = platform.clock.now();
  let state: StoredState = freshState(startMs);
  let reading: SignalReading = buildReading(state, startMs);
  let stopped = false;
  let timer: Cancel | null = null;
  let issuedReads = 0;
  let appliedRead = 0;
  const subscribers = new Set<{ readonly listener: ReadingListener }>();

  const recompute = (): void => {
    reading = buildReading(state, platform.clock.now());
  };

  const notify = (): void => {
    for (const subscriber of [...subscribers]) {
      if (stopped) return;
      if (subscribers.has(subscriber)) subscriber.listener(reading);
    }
  };

  const tick = (): void => {
    if (stopped) return;
    recompute();
    notify();
  };

  const startTimer = (): void => {
    if (timer === null) timer = page.repeat(tick, READING_INTERVAL_MS);
  };

  const stopTimer = (): void => {
    if (timer !== null) {
      timer();
      timer = null;
    }
  };

  const readState = (): void => {
    issuedReads += 1;
    const readNumber = issuedReads;
    platform.storage.get(STATE_KEY).then(
      (value) => {
        if (stopped || readNumber <= appliedRead) return;
        appliedRead = readNumber;
        state = repairState(value, platform.clock.now());
        recompute();
        if (page.isVisible()) notify();
      },
      () => {
        // A failed read keeps the last state; the next change triggers a new read.
      },
    );
  };

  platform.storage.onChanged((area, changes) => {
    if (stopped || area !== 'local' || !Object.hasOwn(changes, STATE_KEY)) return;
    readState();
  });

  const cancelVisibility = page.onVisibilityChange(() => {
    if (stopped) return;
    if (page.isVisible()) {
      if (timer === null) {
        tick();
        startTimer();
      }
    } else {
      stopTimer();
    }
  });

  if (page.isVisible()) startTimer();
  readState();

  return {
    current: () => reading,
    classification: () => classification(),
    settings: () => ({
      calmEffects: state.settings.calmEffects,
      muteEffectsSound: state.settings.muteEffectsSound,
    }),
    subscribe(listener) {
      const subscriber = { listener };
      if (!stopped) subscribers.add(subscriber);
      return () => {
        subscribers.delete(subscriber);
      };
    },
    stop() {
      if (stopped) return;
      stopped = true;
      stopTimer();
      cancelVisibility();
      subscribers.clear();
    },
  };
}
