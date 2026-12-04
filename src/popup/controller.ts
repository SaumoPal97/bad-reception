/**
 * The Popup_Controller: the one popup module that owns time, storage reads and messages
 * (Requirements 2, 3, 16, 17, 19 and 22.3).
 *
 * It reads `state` through the storage adapter, repairs it, and every Refresh_Interval
 * projects it with the pure View_Builder and writes the View_Model to the bound page. It
 * nudges the Service_Worker with a `get-state` Control_Message on open and every
 * Nudge_Interval, so a demo-mode focus session completes in storage on time. Everything
 * it needs from the browser comes in as arguments (the `Platform` and a `PageEnv`), so
 * the same code runs under the Fakes in plain tests.
 *
 * The control handlers (Focus_Control, Settings_Switches, Demo_Slider, Status_Line and
 * the slider guard) live in `createControls` at the end of this module.
 */

import { calmFlag } from '../content/shared/calm';
import { repairState, type RateOverrides, type StoredState } from '../engine';
import type { Platform } from '../platform';
import { announce, startAnnouncer, type AnnouncerState } from './announcer';
import type { ApplyOptions, BoundPage, PageHandlers, SettingKey } from './page';
import { planRates, rateTextsFor, resetRates, type RateTexts } from './rates';
import { buildView, type ViewModel } from './view-model';

/** The Refresh_Interval: how often the View_Model is rebuilt, in milliseconds. */
export const REFRESH_INTERVAL_MS = 250;

/** The Nudge_Interval: how often a Nudge is sent, in milliseconds. */
export const NUDGE_INTERVAL_MS = 1000;

/** The shortest gap between two `set-signal` sends while the Demo_Slider moves (12.6). */
export const SLIDER_SEND_INTERVAL_MS = 100;

/** How long after the last slider input a focused Demo_Slider is left alone (12.7). */
export const SLIDER_HOLD_MS = 1000;

/** The Status_Line text for a Control_Message without a good answer (Requirement 19.3). */
export const NO_ANSWER_TEXT = 'No answer from the extension. Try again.';

/** The Status_Line text when Save is pressed with a Rates field that cannot be saved. */
export const RATES_INVALID_TEXT = 'Rates not saved: fix the marked fields.';

/** The storage key holding the Stored_State. */
const STATE_KEY = 'state';

/** The storage area the Stored_State lives in. */
const STATE_AREA = 'local';

/** The browser bits the controller needs, passed in so tests use fakes (Requirement 22.3). */
export interface PageEnv {
  /** Schedules a repeating callback; returns a handle to cancel it. */
  setInterval(cb: () => void, ms: number): number;
  /** Cancels a callback scheduled with `setInterval`. */
  clearInterval(handle: number): void;
  /** True when `prefers-reduced-motion: reduce` matches. */
  prefersReducedMotion(): boolean;
  /** Calls `listener` when the reduced-motion match changes; returns an unsubscribe. */
  onReducedMotionChange(listener: () => void): () => void;
  /** The pre-built, bound Popup_Page. */
  readonly page: BoundPage;
}

/** A started Popup_Controller. */
export interface PopupController {
  /** Stops both timers and every listener it can remove. Idempotent. */
  stop(): void;
}

/** A Nudge: a `get-state` Control_Message, sent only to make the worker settle and write. */
function nudgeMessage(): { readonly type: 'get-state' } {
  return { type: 'get-state' };
}

/** Does nothing; used to drop a settled promise's value or reason. */
function ignore(): void {
  // Dropped on purpose (Requirement 3.5, 19.5).
}

/** Runs `fn` so that a throw from it never escapes (Requirement 19.5). */
function safely(fn: () => void): void {
  try {
    fn();
  } catch {
    // Swallowed: the popup raises no uncaught error.
  }
}

/**
 * Calls an adapter method that returns a promise, turning a synchronous throw (or a
 * non-promise result) into a promise, so the caller can always attach its handlers.
 */
function attempt(call: () => Promise<unknown>): Promise<unknown> {
  try {
    return Promise.resolve(call());
  } catch (error) {
    return Promise.reject(error);
  }
}

/**
 * Starts the Popup_Controller.
 *
 * Invariants:
 * - takes the Platform and the PageEnv as arguments and reads the clock only through
 *   `platform.clock` (Requirement 2.8, 22.3);
 * - on start, before anything resolves, applies the not-loaded View_Model
 *   (`buildView(undefined, now)`) and the Calm_Flag; then reads `state` through the
 *   storage adapter, sends one Nudge, and starts the Refresh_Interval (250 ms) and
 *   Nudge_Interval (1000 ms) timers (Requirement 2.1, 3.1, 19.1);
 * - every value read goes through `repairState` at the clock reading when it arrives,
 *   so a missing or junk value gives a valid Stored_State; reads again on every
 *   `onChanged` that lists `state` in the `local` area, and ignores other keys and
 *   areas (Requirement 2.2);
 * - each read carries a sequence number and is applied only when no later-issued read
 *   has been applied, so an older value never replaces a newer one (Requirement 2.3);
 *   an applied read rebuilds the View_Model and updates the page at once (2.5);
 * - every Refresh_Interval: `buildView(lastRead, platform.clock.now())`, then
 *   `env.page.apply(model, options)`, then, once a read has been applied, the Announcer
 *   with the model's Announce_Text, writing to the Live_Region through
 *   `env.page.announce` only when it decides to change; the first applied read is
 *   always announced (Requirement 2.4, 16.2, 16.3);
 * - every refresh computes `calmFlag(env.prefersReducedMotion(), calmEffects)` (with
 *   `calmEffects` false before the first read) and calls `env.page.setCalm` only when
 *   the flag differs from the last one set; a reduced-motion change also refreshes at
 *   once (Requirement 17.2);
 * - every Nudge_Interval: one Nudge and, while no read has been applied, one new read
 *   (Requirement 3.2, 3.3, 19.2); no other Nudge is ever sent; a rejected or unanswered
 *   Nudge is dropped (3.5); a failed read keeps the last applied Stored_State (19.2);
 * - writes nothing to storage; changes the Stored_State only by Control_Messages
 *   (Requirement 2.7);
 * - registers the control handlers of `createControls` with `env.page.on`: the
 *   Focus_Control, Settings_Switch and Demo_Slider sends, the Status_Line and the slider
 *   guard (Requirement 8.5, 8.6, 11.2, 11.3, 12.6, 12.7, 19.3, 19.4); every apply passes
 *   `keepSliderValue` from the slider guard, and the View_Model passed to `apply` is
 *   the built one except that a switch toggled since the last applied read shows its
 *   new value until that toggle's message settles or the next read is applied;
 * - catches every throw and rejection from the adapters, the PageEnv and the page, so
 *   it raises no uncaught error and leaves no unhandled rejection (Requirement 19.5);
 * - `stop()` clears both timers, removes the reduced-motion listener, and makes every
 *   later storage change, read result and timer tick a no-op (the storage adapter has
 *   no way to remove its listener, so the listener checks a flag).
 */
export function startController(platform: Platform, env: PageEnv): PopupController {
  const page = env.page;
  let lastRead: StoredState | undefined = undefined;
  let model: ViewModel = buildView(undefined, Number.NaN);
  let announcer: AnnouncerState = startAnnouncer();
  let calm: boolean | null = null;
  let stopped = false;
  let issuedReads = 0;
  let appliedRead = 0;
  const handles: number[] = [];
  let cancelMotion: (() => void) | null = null;

  const controls = createControls({
    platform,
    env,
    currentModel: () => model,
    isStopped: () => stopped,
    storedOverrides: () => lastRead?.settings.rateOverrides ?? {},
  });

  const reducedMotion = (): boolean => {
    try {
      return env.prefersReducedMotion() === true;
    } catch {
      return false;
    }
  };

  const refresh = (): void => {
    if (stopped) return;
    const nowMs = platform.clock.now();
    model = buildView(lastRead, nowMs);
    const shown = controls.adjust(model);
    const options: ApplyOptions = { keepSliderValue: controls.keepSliderValue() };
    safely(() => page.apply(shown, options));
    controls.applyRates();

    if (lastRead !== undefined) {
      const decision = announce(announcer, model.announceText, nowMs);
      announcer = decision.state;
      if (decision.changed) {
        const text = decision.state.text;
        safely(() => page.announce(text));
      }
    }

    const wantCalm = calmFlag(reducedMotion(), lastRead?.settings.calmEffects ?? false);
    if (wantCalm !== calm) {
      calm = wantCalm;
      safely(() => page.setCalm(wantCalm));
    }
  };

  const readState = (): void => {
    if (stopped) return;
    issuedReads += 1;
    const readNumber = issuedReads;
    void attempt(() => platform.storage.get(STATE_KEY)).then(
      (value) =>
        safely(() => {
          if (stopped || readNumber <= appliedRead) return;
          appliedRead = readNumber;
          lastRead = repairState(value, platform.clock.now());
          controls.readApplied();
          refresh();
        }),
      ignore,
    );
  };

  const nudge = (): void => {
    if (stopped) return;
    void attempt(() => platform.runtime.sendMessage(nudgeMessage())).then(ignore, ignore);
  };

  const every = (tick: () => void, ms: number): void => {
    safely(() => {
      handles.push(env.setInterval(() => safely(tick), ms));
    });
  };

  // The not-loaded view and the Calm_Flag go up before anything resolves.
  safely(refresh);

  safely(() => {
    platform.storage.onChanged((area, changes) =>
      safely(() => {
        if (stopped || area !== STATE_AREA || !Object.hasOwn(changes, STATE_KEY)) return;
        readState();
      }),
    );
  });

  safely(() => {
    cancelMotion = env.onReducedMotionChange(() => safely(refresh));
  });

  safely(() => page.on(controls.handlers));

  readState();
  nudge();

  every(refresh, REFRESH_INTERVAL_MS);
  every(() => {
    nudge();
    if (appliedRead === 0) readState();
  }, NUDGE_INTERVAL_MS);

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      for (const handle of handles.splice(0)) {
        safely(() => env.clearInterval(handle));
      }
      const cancel = cancelMotion;
      cancelMotion = null;
      if (cancel !== null) safely(cancel);
      controls.stop();
    },
  };
}

// ---------------------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------------------

/** A Control_Message the controls send (every one but the Nudge). */
type ControlMessage =
  | { readonly type: 'start-focus' }
  | { readonly type: 'cancel-focus' }
  | {
      readonly type: 'update-settings';
      readonly settings: { readonly [K in SettingKey]?: boolean } & {
        readonly rateOverrides?: RateOverrides;
      };
    }
  | { readonly type: 'set-signal'; readonly signal: number };

/** What the control handlers need from the controller. */
interface ControlsContext {
  readonly platform: Platform;
  readonly env: PageEnv;
  /** The View_Model built by the latest refresh (not adjusted by `adjust`). */
  currentModel(): ViewModel;
  /** True once the controller has stopped. */
  isStopped(): boolean;
  /** The last applied Stored_State's `rateOverrides`, or `{}` before the first read. */
  storedOverrides(): RateOverrides;
}

/** What the read and render loop needs from the control handlers. */
interface Controls {
  /** The handlers registered with `env.page.on`. */
  readonly handlers: PageHandlers;
  /** True while the slider guard holds the Demo_Slider value (Requirement 12.7). */
  keepSliderValue(): boolean;
  /** The View_Model to apply: `model`, with any held switch values written over it. */
  adjust(model: ViewModel): ViewModel;
  /** Writes the Rates section from the stored overrides and any text being edited. */
  applyRates(): void;
  /** Tells the controls a read was applied, which releases every held switch (11.3). */
  readApplied(): void;
  /** Ends every pending control send and timer. */
  stop(): void;
}

/**
 * True exactly for the worker's success answer, `{ ok: true, state }` with `state` an
 * object. Never throws (a throwing getter counts as not an answer).
 */
function isOkAnswer(response: unknown): boolean {
  try {
    if (typeof response !== 'object' || response === null) return false;
    const record = response as { readonly ok?: unknown; readonly state?: unknown };
    return record.ok === true && typeof record.state === 'object' && record.state !== null;
  } catch {
    return false;
  }
}

/** True for a whole slider value from 0 to 100. */
function isSliderValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
}

/** A copy of the typed Rates texts with anything that is not a string read as empty. */
function cleanTexts(texts: RateTexts): RateTexts {
  const text = (value: unknown): string => (typeof value === 'string' ? value : '');
  return {
    passiveDrainPerMinute: text(texts.passiveDrainPerMinute),
    intentionalDrainPerMinute: text(texts.intentionalDrainPerMinute),
    awayRefillPerMinute: text(texts.awayRefillPerMinute),
    focusBonus: text(texts.focusBonus),
  };
}

/**
 * Builds the control handlers, the Status_Line and the slider guard.
 *
 * Invariants:
 * - while the current View_Model's `controlsDisabled` is true no handler sends anything;
 *   the Demo_Slider also sends nothing while the model holds no `demoSliderValue`;
 * - the Focus_Control sends one `start-focus` when the current model's `focusAction` is
 *   `start` and one `cancel-focus` when it is `cancel` (Requirement 8.5, 8.6);
 * - a Settings_Switch sends one `update-settings` whose `settings` holds only that
 *   switch's key with its new value (Requirement 11.2); until that message settles or a
 *   read is applied, `adjust` shows the new value so the switch does not flick back
 *   while the answer is on its way; after either, the switch shows the stored value
 *   again (Requirement 11.3);
 * - the Demo_Slider sends `set-signal` at once on an input when no send went in the
 *   last Slider_Send window, and otherwise keeps the latest value and sends it when the
 *   window ends (a trailing send), so slider sends are at least
 *   `SLIDER_SEND_INTERVAL_MS` apart in timer time; `change` drops any pending value and
 *   sends one `set-signal` with the final value (Requirement 12.6);
 * - every Control_Message here goes through `platform.runtime.sendMessage`; an answer
 *   that is `{ ok: true, state }` clears the Status_Line, and anything else (rejection,
 *   a synchronous throw, `undefined`, `{ ok: false }`, any other value) sets it to
 *   `NO_ANSWER_TEXT` (Requirement 19.3, 19.4); answers apply in the order they settle;
 *   `env.page.status` is called only when the shown text changes; the Nudge never
 *   touches the Status_Line, and nothing here changes the view from an answer, since
 *   the view follows storage only;
 * - `keepSliderValue` is true while a pointer is pressed on the slider, or while it has
 *   focus and its last input or change was less than `SLIDER_HOLD_MS` ago on
 *   `platform.clock` (Requirement 12.7);
 * - never lets a throw or rejection escape (Requirement 19.5); after `stop` (or once
 *   the controller has stopped) nothing is sent, the throttle timer is cleared and
 *   late answers are ignored.
 * - the Rates section (Requirement 23): `applyRates` writes `planRates(stored, texts)`
 *   through `env.page.applyRates`, with `texts` the text being edited or, while nothing
 *   is being edited, `rateTextsFor(stored)` written into the fields; Save sends one
 *   `update-settings` holding only `rateOverrides` exactly when `planRates` gives a
 *   `send`, and otherwise sends nothing and sets the Status_Line to
 *   `RATES_INVALID_TEXT`; Reset sends `rateOverrides: {}`; after a good answer to the
 *   latest save or reset the fields follow storage again, and after any other answer
 *   the typed text stays.
 */
function createControls(context: ControlsContext): Controls {
  const { platform, env } = context;
  const page = env.page;

  let statusShown: string | null = null;
  const setStatus = (text: string | null): void => {
    if (context.isStopped() || text === statusShown) return;
    statusShown = text;
    safely(() => page.status(text));
  };

  const send = (message: ControlMessage, onSettled: (ok: boolean) => void = ignore): void => {
    if (context.isStopped()) return;
    void attempt(() => platform.runtime.sendMessage(message)).then(
      (response) =>
        safely(() => {
          const ok = isOkAnswer(response);
          onSettled(ok);
          setStatus(ok ? null : NO_ANSWER_TEXT);
        }),
      () =>
        safely(() => {
          onSettled(false);
          setStatus(NO_ANSWER_TEXT);
        }),
    );
  };

  const locked = (): boolean => context.isStopped() || context.currentModel().controlsDisabled;
  const sliderLocked = (): boolean => locked() || context.currentModel().demoSliderValue === null;

  // Settings_Switches toggled since the last applied read, each with a token so a late
  // answer to an older toggle does not release a newer one.
  const held = new Map<SettingKey, { readonly value: boolean; readonly token: number }>();
  let nextToken = 0;

  // The slider throttle: an open window means a send went less than one interval ago.
  let windowHandle: number | null = null;
  let pendingValue: number | null = null;

  // The slider guard.
  let sliderFocused = false;
  let sliderPressed = false;
  let lastSliderInputMs = Number.NEGATIVE_INFINITY;

  const closeWindow = (): void => {
    const handle = windowHandle;
    windowHandle = null;
    if (handle !== null) safely(() => env.clearInterval(handle));
  };

  const sendSignal = (signal: number): void => {
    send({ type: 'set-signal', signal });
  };

  const windowEnded = (): void => {
    const value = pendingValue;
    pendingValue = null;
    if (value === null || sliderLocked()) {
      closeWindow();
      return;
    }
    // The window stays open: the trailing send starts the next one.
    sendSignal(value);
  };

  const openWindow = (): void => {
    if (windowHandle !== null) return;
    safely(() => {
      windowHandle = env.setInterval(() => safely(windowEnded), SLIDER_SEND_INTERVAL_MS);
    });
  };

  const noteSliderInput = (): void => {
    lastSliderInputMs = platform.clock.now();
  };

  // The Rates section: the texts being edited (null while the fields show the stored
  // overrides) and a token so only the latest save or reset releases them.
  let editing: RateTexts | null = null;
  let ratesToken = 0;

  const applyRates = (): void => {
    const stored = context.storedOverrides();
    const plan = planRates(stored, editing ?? rateTextsFor(stored));
    const view = { disabled: locked(), fields: plan.fields, fill: editing === null };
    safely(() => page.applyRates?.(view));
  };

  const sendRates = (rateOverrides: RateOverrides, shownMeanwhile: RateTexts): void => {
    ratesToken += 1;
    const token = ratesToken;
    editing = shownMeanwhile;
    send({ type: 'update-settings', settings: { rateOverrides } }, (ok) => {
      // On success the fields show the stored overrides again from the next refresh; on
      // failure the typed text stays so the user can try again.
      if (ok && ratesToken === token) editing = null;
    });
    applyRates();
  };

  const handlers: PageHandlers = {
    onFocusControl: () => {
      if (locked()) return;
      const action = context.currentModel().focusAction;
      send(action === 'cancel' ? { type: 'cancel-focus' } : { type: 'start-focus' });
    },
    onToggle: (key, value) => {
      if (locked() || typeof value !== 'boolean') return;
      nextToken += 1;
      const token = nextToken;
      held.set(key, { value, token });
      const settings: { [K in SettingKey]?: boolean } = {};
      settings[key] = value;
      send({ type: 'update-settings', settings }, () => {
        if (held.get(key)?.token === token) held.delete(key);
      });
    },
    onSliderInput: (value) => {
      noteSliderInput();
      if (sliderLocked() || !isSliderValue(value)) return;
      if (windowHandle === null) {
        sendSignal(value);
        openWindow();
      } else {
        pendingValue = value;
      }
    },
    onSliderChange: (value) => {
      noteSliderInput();
      pendingValue = null;
      if (sliderLocked() || !isSliderValue(value)) return;
      sendSignal(value);
      openWindow();
    },
    onSliderFocus: (focused) => {
      sliderFocused = focused === true;
    },
    onSliderPointer: (pressed) => {
      sliderPressed = pressed === true;
    },
    onRatesInput: (texts) => {
      if (locked()) return;
      editing = cleanTexts(texts);
      applyRates();
    },
    onRatesSave: (texts) => {
      if (locked()) return;
      const typed = cleanTexts(texts);
      const plan = planRates(context.storedOverrides(), typed);
      if (plan.send === null) {
        editing = typed;
        setStatus(RATES_INVALID_TEXT);
        applyRates();
        return;
      }
      sendRates(plan.send, typed);
    },
    onRatesReset: () => {
      if (locked()) return;
      sendRates(resetRates(), rateTextsFor({}));
    },
  };

  return {
    handlers,
    applyRates,
    keepSliderValue: () =>
      sliderPressed ||
      (sliderFocused && platform.clock.now() - lastSliderInputMs < SLIDER_HOLD_MS),
    adjust: (model) => {
      if (held.size === 0) return model;
      const settings: { -readonly [K in SettingKey]: boolean } = { ...model.settings };
      for (const [key, entry] of held) settings[key] = entry.value;
      return { ...model, settings };
    },
    readApplied: () => {
      held.clear();
    },
    stop: () => {
      pendingValue = null;
      closeWindow();
      held.clear();
    },
  };
}
