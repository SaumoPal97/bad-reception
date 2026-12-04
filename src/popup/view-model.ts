import { stageForSignal } from '../content/shared/stages';
import {
  activeConfig,
  combinedContextAt,
  settle,
  type EngineConfig,
  type FocusAbandonedBy,
  type FocusSession,
  type StoredState,
} from '../engine';
import {
  activityText,
  announceText,
  countdownText,
  demoLabel,
  displayedSignal,
  focusHint,
  outcomeText,
  sessionLengthText,
  signalText,
  stageName,
  type Activity,
} from './text';
import { weekView, type WeekView } from './week-text';

/** The Focus_Control's single choice: start a session or cancel the running one. */
export type FocusAction = 'start' | 'cancel';

/** Everything the Popup_Controller writes to the DOM. Plain data only. */
export interface ViewModel {
  readonly loaded: boolean;
  /** Integer 0..100; 0 when not loaded. */
  readonly displayedSignal: number;
  /** Integer 0..5; 0 when not loaded. */
  readonly barCount: number;
  /** "Signal N of 100", or "Tuning in…" when not loaded. */
  readonly signalText: string;
  readonly stageName: string;
  readonly announceText: string;
  readonly activityText: string;
  readonly focusAction: FocusAction;
  readonly focusLabel: string;
  readonly focusHint: string;
  /** "M:SS left" while a session runs, else null. */
  readonly countdown: string | null;
  /** Outcome_Text when no session runs, else null. */
  readonly outcome: string | null;
  /** Present exactly when demo mode is on. */
  readonly demoLabel: string | null;
  /** The Displayed_Signal when demo mode is on, else null. */
  readonly demoSliderValue: number | null;
  readonly settings: {
    readonly calmEffects: boolean;
    readonly muteEffectsSound: boolean;
    readonly demoMode: boolean;
    readonly phoneWindow: boolean;
  };
  /** True exactly when not loaded (Requirement 15.7). */
  readonly controlsDisabled: boolean;
  /** The weekly reception report's lines; absent while not loaded. */
  readonly week?: WeekView;
}

/** The number of reception bars in stage 0; each worse stage shows one fewer. */
const MAX_BARS = 5;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;

const NOT_LOADED_TEXT = 'Tuning in…';
const NOT_LOADED_FOCUS_LABEL = 'Start focus session';
const CANCEL_LABEL = 'Cancel focus session';

/**
 * The length a start-focus Control_Message would give now: the Active_Config
 * focusSessionMinutes × 60000 ms, divided by demoMultiplier while demo mode is
 * on. Multiplying before dividing keeps the default demo length exactly 25000.
 */
function startLengthMs(config: EngineConfig, demoMode: boolean): number {
  const lengthMs = config.focusSessionMinutes * MS_PER_MINUTE;
  return demoMode ? lengthMs / config.demoMultiplier : lengthMs;
}

interface FocusParts {
  readonly countdown: string | null;
  readonly outcome: string | null;
}

/** The Countdown while a session runs, otherwise the Outcome_Text. Never both. */
function focusParts(
  focus: FocusSession | null,
  focusAbandonedBy: FocusAbandonedBy,
  settledAtMs: number,
  focusBonus: number,
): FocusParts {
  if (focus === null) {
    return { countdown: null, outcome: outcomeText(null, focusAbandonedBy, focusBonus) };
  }
  if (focus.status === 'running') {
    return {
      countdown: countdownText(focus.startedAtMs, focus.lengthMs, settledAtMs),
      outcome: null,
    };
  }
  return { countdown: null, outcome: outcomeText(focus, focusAbandonedBy, focusBonus) };
}

/** The View_Model before the first storage read: nothing known, every control disabled. */
function notLoadedView(): ViewModel {
  return {
    loaded: false,
    displayedSignal: 0,
    barCount: 0,
    signalText: NOT_LOADED_TEXT,
    stageName: '',
    announceText: '',
    activityText: '',
    focusAction: 'start',
    focusLabel: NOT_LOADED_FOCUS_LABEL,
    focusHint: '',
    countdown: null,
    outcome: null,
    demoLabel: null,
    demoSliderValue: null,
    settings: {
      calmEffects: false,
      muteEffectsSound: false,
      demoMode: false,
      phoneWindow: false,
    },
    controlsDisabled: true,
  };
}

/**
 * Builds the View_Model (the View_Builder).
 *
 * Invariants:
 * - pure and total: never throws for any valid Stored_State (or undefined) and
 *   any number as nowMs, including NaN and infinities; keeps no state between
 *   calls; uses no Chrome API, DOM, storage, timer, clock or random source;
 *   never mutates its input, and returns a new object each call that shares
 *   no object with the input;
 * - given no Stored_State, returns a not-loaded View_Model: loaded false,
 *   signalText "Tuning in…", controlsDisabled true, displayedSignal and
 *   barCount 0, focusAction start, countdown, outcome, demoLabel and
 *   demoSliderValue null, every switch unchecked, and the remaining texts
 *   empty except the neutral label "Start focus session";
 * - otherwise projects the state with settle(state, nowMs) and takes the
 *   Active_Config with activeConfig(projected.settings); the Displayed_Signal
 *   is displayedSignal(projected.signal), an integer 0..100 whose stage equals
 *   stageForSignal(projected.signal); barCount is 5 - that stage; signalText
 *   is "Signal N of 100" with N the Displayed_Signal; stageName and
 *   announceText name the same stage; loaded true and controlsDisabled false;
 * - the Activity is combinedContextAt(projected.tabs, projected.settledAtMs);
 * - offers exactly one FocusAction: cancel while projected.focus is running,
 *   start otherwise; the two are never offered together; the start label
 *   names the length a start-focus would give now (focusSessionMinutes ×
 *   60000 ms, divided by demoMultiplier while demo mode is on);
 * - countdown is present exactly while projected.focus is running, computed
 *   only from that session's own startedAtMs and lengthMs and
 *   projected.settledAtMs; outcome is present exactly when it is not running,
 *   from projected.focusAbandonedBy and the Active_Config focusBonus;
 * - holds a demoLabel exactly when the projected demoMode setting is true, and
 *   a demoSliderValue (the Displayed_Signal) under the same condition;
 * - settings mirrors the projected calmEffects, muteEffectsSound, demoMode and
 *   phoneWindow;
 * - `week` holds the five lines of the weekly report from the projected state's record
 *   (`weekView`), in whole minutes; it is absent while not loaded;
 * - every field is a plain string, finite number, boolean, null or a plain
 *   object of such values.
 */
export function buildView(state: StoredState | undefined, nowMs: number): ViewModel {
  if (state === undefined) {
    return notLoadedView();
  }
  const projected = settle(state, nowMs);
  const config = activeConfig(projected.settings);
  const { demoMode, calmEffects, muteEffectsSound, phoneWindow } = projected.settings;

  const displayed = displayedSignal(projected.signal);
  const stage = stageForSignal(displayed);

  const activity: Activity = combinedContextAt(projected.tabs, projected.settledAtMs);

  const focusAction: FocusAction = projected.focus?.status === 'running' ? 'cancel' : 'start';
  const lengthMs = startLengthMs(config, demoMode);
  const focusLabel =
    focusAction === 'cancel' ? CANCEL_LABEL : `Start ${sessionLengthText(lengthMs)} focus session`;
  const { countdown, outcome } = focusParts(
    projected.focus,
    projected.focusAbandonedBy,
    projected.settledAtMs,
    config.focusBonus,
  );

  return {
    loaded: true,
    displayedSignal: displayed,
    barCount: MAX_BARS - stage,
    signalText: signalText(displayed),
    stageName: stageName(stage),
    announceText: announceText(displayed, stage),
    activityText: activityText(activity, displayed, projected.signal),
    focusAction,
    focusLabel,
    focusHint: focusHint(
      focusAction,
      demoMode,
      config.focusSessionMinutes,
      lengthMs / MS_PER_SECOND,
    ),
    countdown,
    outcome,
    demoLabel: demoLabel(demoMode, config.demoMultiplier),
    demoSliderValue: demoMode ? displayed : null,
    settings: { calmEffects, muteEffectsSound, demoMode, phoneWindow },
    controlsDisabled: false,
    week: weekView(projected.week),
  };
}
