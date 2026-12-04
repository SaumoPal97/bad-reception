import { DEFAULT_CONFIG, createConfig, validateConfig, type EngineConfig } from './config';
import type { FocusSession } from './focus';
import { FRESH_SIGNAL, sanitiseSignal } from './sanitise';
import { repairWeek, type DayRecord } from './week';

/** One tab currently counted as viewing. */
export interface TabEntry {
  readonly context: 'passive' | 'intentional';
  /** Finite, and no greater than the Stored_State's settledAtMs. */
  readonly lastReportMs: number;
}

/** Zero or more EngineConfig fields, each a finite number, that pass validateConfig. */
export interface RateOverrides {
  readonly [field: string]: number;
}

export interface Settings {
  readonly demoMode: boolean;
  readonly calmEffects: boolean;
  readonly muteEffectsSound: boolean;
  /** Move Instagram and X tabs into a phone-sized window (device-frame Requirement 14). */
  readonly phoneWindow: boolean;
  readonly rateOverrides: RateOverrides;
}

/**
 * Why the most recent focus session was abandoned: `cancel` (a cancel-focus
 * message), `tracked-site` (a Viewing report during the session), or null when
 * the session was not abandoned or the reason is not known.
 */
export type FocusAbandonedBy = 'cancel' | 'tracked-site' | null;

/**
 * The one plain-data object kept in storage under the key `state`.
 *
 * Invariant: focusAbandonedBy is null unless focus is an abandoned session.
 */
export interface StoredState {
  readonly version: 1;
  /** Finite, 0..100. */
  readonly signal: number;
  /** Finite. */
  readonly settledAtMs: number;
  /** Keyed by the tab id written as a canonical decimal string. */
  readonly tabs: { readonly [tabId: string]: TabEntry };
  /** The most recent focus session, or null. */
  readonly focus: FocusSession | null;
  /** Why focus was abandoned; null unless focus is an abandoned session. */
  readonly focusAbandonedBy: FocusAbandonedBy;
  readonly settings: Settings;
  /**
   * The weekly reception report: one record per local calendar day, in date order, at most
   * seven. Missing in a state written before the report existed; `repairState` fills it.
   */
  readonly week?: readonly DayRecord[];
}

/** The Stored_State version this code writes. */
export const STATE_VERSION = 1;

type Fields = { readonly [key: string]: unknown };

const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG) as readonly (keyof EngineConfig)[];

const TAB_KEY = /^(0|[1-9][0-9]*)$/;

/** Replaces -0 with 0, so a stored number survives a JSON round trip unchanged. */
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/** A finite clock reading is kept; a non-finite one becomes 0 (the epoch). */
function sanitiseClock(nowMs: number): number {
  return Number.isFinite(nowMs) ? noNegativeZero(nowMs) : 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Returns the value as a record when it is a plain object, otherwise null. Never throws. */
function asRecord(value: unknown): Fields | null {
  try {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return null;
    }
    const proto: unknown = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
      return null;
    }
    return value as Fields;
  } catch {
    return null;
  }
}

/** Reads an own field once. A missing field, or one whose read throws, gives undefined. */
function readField(record: Fields, key: string): unknown {
  try {
    return Object.hasOwn(record, key) ? record[key] : undefined;
  } catch {
    return undefined;
  }
}

/** The own enumerable string keys, or none when listing them throws. */
function ownKeys(record: Fields): readonly string[] {
  try {
    return Object.keys(record);
  } catch {
    return [];
  }
}

function isTabKey(key: string): boolean {
  return TAB_KEY.test(key) && Number.isSafeInteger(Number(key));
}

function isTabContext(value: unknown): value is TabEntry['context'] {
  return value === 'passive' || value === 'intentional';
}

function isFocusStatus(value: unknown): value is FocusSession['status'] {
  return value === 'running' || value === 'completed' || value === 'abandoned';
}

function isConfigKey(key: string): key is keyof EngineConfig {
  return (CONFIG_KEYS as readonly string[]).includes(key);
}

function freshSettings(): Settings {
  return {
    demoMode: false,
    calmEffects: false,
    muteEffectsSound: false,
    phoneWindow: true,
    rateOverrides: {},
  };
}

function toPartialConfig(overrides: RateOverrides): Partial<EngineConfig> {
  const partial: { -readonly [K in keyof EngineConfig]?: number } = {};
  for (const key of CONFIG_KEYS) {
    const value = overrides[key];
    if (typeof value === 'number') {
      partial[key] = value;
    }
  }
  return partial;
}

function repairTabEntry(value: unknown, settledAtMs: number): TabEntry | null {
  const record = asRecord(value);
  if (record === null) {
    return null;
  }
  const context = readField(record, 'context');
  const lastReportMs = readField(record, 'lastReportMs');
  if (!isTabContext(context) || !isFiniteNumber(lastReportMs)) {
    return null;
  }
  return { context, lastReportMs: noNegativeZero(Math.min(lastReportMs, settledAtMs)) };
}

function repairTabs(value: unknown, settledAtMs: number): StoredState['tabs'] {
  const tabs: { [tabId: string]: TabEntry } = {};
  const record = asRecord(value);
  if (record === null) {
    return tabs;
  }
  for (const key of ownKeys(record)) {
    if (!isTabKey(key)) {
      continue;
    }
    const entry = repairTabEntry(readField(record, key), settledAtMs);
    if (entry !== null) {
      tabs[key] = entry;
    }
  }
  return tabs;
}

function repairFocus(value: unknown): FocusSession | null {
  const record = asRecord(value);
  if (record === null) {
    return null;
  }
  const status = readField(record, 'status');
  const startedAtMs = readField(record, 'startedAtMs');
  const lengthMs = readField(record, 'lengthMs');
  if (!isFocusStatus(status) || !isFiniteNumber(startedAtMs) || !isFiniteNumber(lengthMs)) {
    return null;
  }
  if (!(lengthMs > 0)) {
    return null;
  }
  return { status, startedAtMs: noNegativeZero(startedAtMs), lengthMs };
}

function repairOverrides(value: unknown): RateOverrides {
  const record = asRecord(value);
  if (record === null) {
    return {};
  }
  const overrides: { [field: string]: number } = {};
  for (const key of ownKeys(record)) {
    const field = readField(record, key);
    if (!isConfigKey(key) || !isFiniteNumber(field)) {
      return {};
    }
    overrides[key] = noNegativeZero(field);
  }
  if (!validateConfig(createConfig(toPartialConfig(overrides))).ok) {
    return {};
  }
  return overrides;
}

function repairFlag(value: unknown): boolean {
  return typeof value === 'boolean' ? value : false;
}

/** A flag that is on unless it is stored as false: missing or junk values become true. */
function repairOnFlag(value: unknown): boolean {
  return typeof value === 'boolean' ? value : true;
}

/** Keeps cancel or tracked-site only beside an abandoned session; anything else is null. */
function repairAbandonedBy(value: unknown, focus: FocusSession | null): FocusAbandonedBy {
  if (focus === null || focus.status !== 'abandoned') {
    return null;
  }
  return value === 'cancel' || value === 'tracked-site' ? value : null;
}

function repairSettings(value: unknown): Settings {
  const record = asRecord(value);
  if (record === null) {
    return freshSettings();
  }
  return {
    demoMode: repairFlag(readField(record, 'demoMode')),
    calmEffects: repairFlag(readField(record, 'calmEffects')),
    muteEffectsSound: repairFlag(readField(record, 'muteEffectsSound')),
    phoneWindow: repairOnFlag(readField(record, 'phoneWindow')),
    rateOverrides: repairOverrides(readField(record, 'rateOverrides')),
  };
}

function repairRecord(value: unknown, nowMs: number): StoredState {
  const record = asRecord(value);
  if (record === null) {
    return freshState(nowMs);
  }
  const rawSignal = readField(record, 'signal');
  const signal = typeof rawSignal === 'number' ? sanitiseSignal(rawSignal) : FRESH_SIGNAL;
  const rawSettledAtMs = readField(record, 'settledAtMs');
  const settledAtMs = isFiniteNumber(rawSettledAtMs)
    ? noNegativeZero(rawSettledAtMs)
    : sanitiseClock(nowMs);
  const focus = repairFocus(readField(record, 'focus'));
  return {
    version: STATE_VERSION,
    signal: noNegativeZero(signal),
    settledAtMs,
    tabs: repairTabs(readField(record, 'tabs'), settledAtMs),
    focus,
    focusAbandonedBy: repairAbandonedBy(readField(record, 'focusAbandonedBy'), focus),
    settings: repairSettings(readField(record, 'settings')),
    week: repairWeek(readField(record, 'week')),
  };
}

/**
 * Builds the Stored_State of a fresh install.
 *
 * Invariants: pure and never throws; returns a new object each call with
 * version 1, signal 100 (FRESH_SIGNAL), no Tab_Entries, focus null,
 * focusAbandonedBy null, all three flags false, phoneWindow true, empty rateOverrides and
 * an empty weekly record;
 * settledAtMs is the clock reading when it is finite, and 0 (the epoch) when
 * it is NaN or infinite, the same choice startFocusSession makes for a
 * non-finite start time; -0 is stored as 0.
 */
export function freshState(nowMs: number): StoredState {
  return {
    version: STATE_VERSION,
    signal: FRESH_SIGNAL,
    settledAtMs: sanitiseClock(nowMs),
    tabs: {},
    focus: null,
    focusAbandonedBy: null,
    settings: freshSettings(),
    week: [],
  };
}

/**
 * Turns any value read from storage into a valid Stored_State.
 *
 * Invariants: pure and never throws, including for getters that throw and
 * for proxies (each field is read once, and any failure counts as a missing
 * field); never mutates the input; a missing value or one that is not a plain
 * object gives freshState(nowMs); otherwise each known field is repaired on
 * its own and unknown fields are dropped:
 * - version is always 1;
 * - a signal that is not a number becomes 100, a number goes through
 *   sanitiseSignal;
 * - a settledAtMs that is not finite becomes the clock reading, or 0 when
 *   the clock reading is not finite either;
 * - a Tab_Entry is dropped when its key is not a canonical decimal
 *   non-negative safe integer (so "07", "-1", "1.5" and "abc" are dropped),
 *   its context is not passive or intentional, or its lastReportMs is not
 *   finite; a kept entry's lastReportMs is clamped to the repaired
 *   settledAtMs and its extra fields are dropped;
 * - focus is null unless status is running, completed or abandoned,
 *   startedAtMs is finite and lengthMs is finite and greater than 0;
 * - focusAbandonedBy is kept only when it is cancel or tracked-site and the
 *   repaired focus is an abandoned session; it is null when it is missing,
 *   has any other value, or focus is null, running or completed (so a state
 *   written before the field existed needs no migration and version stays 1);
 * - a demoMode, calmEffects or muteEffectsSound flag that is not a boolean
 *   becomes false; a phoneWindow that is missing or not a boolean becomes
 *   true (so a state written before the setting existed turns it on and
 *   keeps every other field);
 * - rateOverrides become empty unless they are a plain object of
 *   EngineConfig fields with finite numbers whose createConfig passes
 *   validateConfig;
 * - the weekly record `week` goes through repairWeek: missing or not an array gives an
 *   empty record, bad days are dropped and at most seven days in date order remain, with
 *   every other field exactly as it would be without the record.
 * Every -0 is stored as 0, so the result holds only plain objects, strings,
 * finite numbers, booleans and null and survives structuredClone and a JSON
 * round trip unchanged. Repair is idempotent: repairing a valid Stored_State
 * returns an equal (new) object whatever the clock reading.
 */
export function repairState(value: unknown, nowMs: number): StoredState {
  try {
    return repairRecord(value, nowMs);
  } catch {
    return freshState(nowMs);
  }
}

/**
 * The Active_Config for some settings.
 *
 * Invariants: pure and never throws; returns createConfig of the
 * rateOverrides when that passes validateConfig, otherwise DEFAULT_CONFIG;
 * fields that are not EngineConfig fields, or not numbers, are ignored; the
 * result always passes validateConfig.
 */
export function activeConfig(settings: Settings): EngineConfig {
  try {
    const result = validateConfig(createConfig(toPartialConfig(settings.rateOverrides)));
    return result.ok ? result.config : DEFAULT_CONFIG;
  } catch {
    return DEFAULT_CONFIG;
  }
}
