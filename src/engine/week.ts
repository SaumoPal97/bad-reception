import type { ViewingContext } from './sanitise';

/**
 * One local calendar day of the weekly reception report. Plain data: `day` is the local
 * date as `YYYY-MM-DD`, the two times are real seconds (never scaled by demo mode), the two
 * counts are whole numbers.
 */
export interface DayRecord {
  readonly day: string;
  /** Seconds viewed passively on this day. Finite, 0 or more. */
  readonly passiveSeconds: number;
  /** Seconds viewed intentionally on this day. Finite, 0 or more. */
  readonly intentionalSeconds: number;
  /** How many times the signal reached zero on this day. Whole number, 0 or more. */
  readonly zeroCount: number;
  /** Focus sessions completed on this day. Whole number, 0 or more. */
  readonly focusCount: number;
}

/** The most days the record ever holds: today and the six days before it. */
export const WEEK_DAYS = 7;

/** The latest clock reading used for a day key, so a key always has a 4 digit year. */
const MAX_DAY_MS = 253_402_214_400_000;

/** The most midnights one recorded stretch is split at; a real stretch crosses at most two. */
const MAX_SPLITS = 400;

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

function clampMs(ms: number): number {
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.min(ms, MAX_DAY_MS);
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0');
}

/**
 * The local calendar day of a clock reading, as `YYYY-MM-DD`.
 *
 * Invariants: pure and never throws; uses the runtime's local time zone (the only
 * environment input); a reading that is not finite or is negative counts as the epoch,
 * and one past year 9999 as the last day of year 9999, so the key always matches
 * `DAY_KEY` and keys sort in date order as strings.
 */
export function localDayKey(ms: number): string {
  const date = new Date(clampMs(ms));
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
}

/**
 * The first local midnight strictly after a clock reading.
 *
 * Invariants: pure and never throws; the result is greater than the clamped reading, so a
 * loop that steps by it always advances; the day key of the result differs from the day
 * key of the reading.
 */
export function nextLocalMidnight(ms: number): number {
  const at = clampMs(ms);
  const date = new Date(at);
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime();
  return Number.isFinite(next) && next > at ? next : at + 3_600_000;
}

/** The day key `days` calendar days after `day` (negative: before), or `day` if it is not a key. */
function shiftDay(day: string, days: number): string {
  const match = DAY_KEY.exec(day);
  if (match === null) return day;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days);
  return localDayKey(date.getTime());
}

function isDayKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = DAY_KEY.exec(value);
  if (match === null) return false;
  const month = Number(match[2]);
  const dayOfMonth = Number(match[3]);
  if (month < 1 || month > 12 || dayOfMonth < 1 || dayOfMonth > 31) return false;
  const check = new Date(Number(match[1]), month - 1, dayOfMonth);
  return check.getMonth() === month - 1 && check.getDate() === dayOfMonth;
}

function seconds(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

function field(record: object, key: string): unknown {
  try {
    return Object.hasOwn(record, key) ? (record as Record<string, unknown>)[key] : undefined;
  } catch {
    return undefined;
  }
}

/** Sorts by day, keeps the later duplicate out, and keeps the latest WEEK_DAYS days. */
function normalise(days: readonly DayRecord[]): readonly DayRecord[] {
  const byDay = new Map<string, DayRecord>();
  for (const record of days) {
    if (!byDay.has(record.day)) byDay.set(record.day, record);
  }
  const sorted = [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return sorted.slice(-WEEK_DAYS);
}

/**
 * Turns any stored value into a valid weekly record.
 *
 * Invariants: pure and never throws, including for getters that throw; never mutates its
 * input; a missing value or one that is not an array gives an empty record (so a state
 * written before the record existed needs no migration); an element that is not a plain
 * object with a real calendar `day` is dropped; its times and counts become finite numbers
 * of 0 or more and whole numbers of 0 or more; two elements for one day keep the first;
 * the result is in date order with at most WEEK_DAYS days; it does not depend on the
 * clock, so repairing a valid record returns an equal one.
 */
export function repairWeek(value: unknown): readonly DayRecord[] {
  try {
    if (!Array.isArray(value)) return [];
    const days: DayRecord[] = [];
    for (const item of value as unknown[]) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
      const day = field(item, 'day');
      if (!isDayKey(day)) continue;
      days.push({
        day,
        passiveSeconds: seconds(field(item, 'passiveSeconds')),
        intentionalSeconds: seconds(field(item, 'intentionalSeconds')),
        zeroCount: count(field(item, 'zeroCount')),
        focusCount: count(field(item, 'focusCount')),
      });
    }
    return normalise(days);
  } catch {
    return [];
  }
}

function update(
  week: readonly DayRecord[],
  day: string,
  change: (record: DayRecord) => DayRecord,
): readonly DayRecord[] {
  const found = week.find((record) => record.day === day);
  const base: DayRecord = found ?? {
    day,
    passiveSeconds: 0,
    intentionalSeconds: 0,
    zeroCount: 0,
    focusCount: 0,
  };
  const changed = change(base);
  const others = week.filter((record) => record.day !== day);
  return normalise([...others, changed]);
}

/** Adds whole milliseconds to a seconds total kept as whole milliseconds, so sums are exact. */
function addMs(totalSeconds: number, addedMs: number): number {
  return (Math.round(totalSeconds * 1000) + addedMs) / 1000;
}

/**
 * Adds viewing time to the record.
 *
 * Invariants: pure and never throws; never mutates the input; an `away` context, or an
 * interval that is empty, backwards or not finite, returns the input unchanged; otherwise
 * the real time of `[fromMs, toMs)` is added to the passive or intentional total of the
 * local day each part falls in, split at every local midnight, so every second is counted
 * once, on the day it was viewed. Each boundary is rounded to a whole millisecond and the
 * totals are kept as whole milliseconds (written in seconds), so splitting an interval at
 * any moment and recording the parts adds exactly what recording it whole does, and the
 * seconds added are `(round(toMs) − round(fromMs)) / 1000`. Demo mode is not an input: the
 * seconds are real time.
 */
export function recordViewing(
  week: readonly DayRecord[],
  context: ViewingContext,
  fromMs: number,
  toMs: number,
): readonly DayRecord[] {
  if (context === 'away' || !Number.isFinite(fromMs) || !Number.isFinite(toMs) || !(toMs > fromMs)) {
    return week;
  }
  let result = week;
  let cursor = fromMs;
  for (let i = 0; i < MAX_SPLITS && cursor < toMs; i += 1) {
    const end = Math.min(toMs, nextLocalMidnight(cursor));
    if (!(end > cursor)) break;
    const addedMs = Math.round(end) - Math.round(cursor);
    result = update(result, localDayKey(cursor), (record) =>
      context === 'passive'
        ? { ...record, passiveSeconds: addMs(record.passiveSeconds, addedMs) }
        : { ...record, intentionalSeconds: addMs(record.intentionalSeconds, addedMs) },
    );
    cursor = end;
  }
  return result;
}

/**
 * Counts one time the signal reached zero, on the day of `atMs`.
 *
 * Invariants: pure and never throws; never mutates the input; adds exactly 1 to that
 * day's `zeroCount` (creating the day), so no total ever goes down.
 */
export function recordZero(week: readonly DayRecord[], atMs: number): readonly DayRecord[] {
  return update(week, localDayKey(atMs), (record) => ({ ...record, zeroCount: record.zeroCount + 1 }));
}

/**
 * Counts one completed focus session, on the day of `atMs`.
 *
 * Invariants: as `recordZero`, for `focusCount`.
 */
export function recordFocus(week: readonly DayRecord[], atMs: number): readonly DayRecord[] {
  return update(week, localDayKey(atMs), (record) => ({ ...record, focusCount: record.focusCount + 1 }));
}

/**
 * Drops the days older than the last week.
 *
 * Invariants: pure and never throws; never mutates the input; keeps exactly the days that
 * are today (the local day of `nowMs`) or up to six calendar days before it, in date order,
 * and nothing else, so at most WEEK_DAYS days remain; a day later than today is kept (the
 * clock may have gone back) as long as the total stays within WEEK_DAYS, the latest ones
 * winning; every kept day is unchanged.
 */
export function pruneWeek(week: readonly DayRecord[], nowMs: number): readonly DayRecord[] {
  const oldest = shiftDay(localDayKey(nowMs), -(WEEK_DAYS - 1));
  return normalise(week.filter((record) => record.day >= oldest));
}

/** What the popup reads from a record, in real seconds and counts. */
export interface WeekTotals {
  readonly passiveSeconds: number;
  readonly intentionalSeconds: number;
  readonly zeroCount: number;
  readonly focusCount: number;
  /** The day with the most viewing time (passive plus intentional), or null when none has any. */
  readonly busiestDay: string | null;
}

/**
 * The totals of a weekly record.
 *
 * Invariants: pure and never throws; each total is the sum over the days, so it never
 * decreases when a day is added or a day's total grows; `busiestDay` is the day with the
 * largest passive plus intentional seconds above 0 (the earliest such day on a tie), or
 * null when no day has any viewing time.
 */
export function weekTotals(week: readonly DayRecord[]): WeekTotals {
  let passiveSeconds = 0;
  let intentionalSeconds = 0;
  let zeroCount = 0;
  let focusCount = 0;
  let busiestDay: string | null = null;
  let busiest = 0;
  for (const record of week) {
    passiveSeconds += record.passiveSeconds;
    intentionalSeconds += record.intentionalSeconds;
    zeroCount += record.zeroCount;
    focusCount += record.focusCount;
    const total = record.passiveSeconds + record.intentionalSeconds;
    if (total > busiest) {
      busiest = total;
      busiestDay = record.day;
    }
  }
  return { passiveSeconds, intentionalSeconds, zeroCount, focusCount, busiestDay };
}
