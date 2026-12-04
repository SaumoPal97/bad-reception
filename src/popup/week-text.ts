import { weekTotals, type DayRecord } from '../engine';

/** The collapsed section's summary (the weekly reception report). */
export const WEEK_SUMMARY = 'This week';

/** The weekday names, Sunday first, as `Date.getDay` counts them. */
const WEEKDAYS: readonly string[] = Object.freeze([
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]);

/** The weekly report's five lines, in plain words. Plain strings only. */
export interface WeekView {
  /** "Time on feeds: 12 minutes". */
  readonly feeds: string;
  /** "Time on chosen videos: 1 minute". */
  readonly videos: string;
  /** "Times off the air: 2". */
  readonly offAir: string;
  /** "Focus sessions completed: 3". */
  readonly focus: string;
  /** "Busiest day: Monday", or "Busiest day: none yet". */
  readonly busiest: string;
}

/**
 * A length of time in whole minutes, in words.
 *
 * Invariants: pure and total; `floor(seconds / 60)` minutes, never rounded up, so 119
 * seconds is "1 minute"; a negative, NaN or non-finite number counts as 0; "1 minute" for
 * one and "N minutes" otherwise.
 */
export function minutesText(seconds: number): string {
  const minutes = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds / 60) : 0;
  return minutes === 1 ? '1 minute' : `${String(minutes)} minutes`;
}

/**
 * The weekday name of a `YYYY-MM-DD` day key.
 *
 * Invariants: pure and total; the English weekday of that local calendar date, or "none
 * yet" for anything that is not a day key.
 */
export function weekdayName(day: string | null): string {
  const match = day === null ? null : /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return 'none yet';
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return WEEKDAYS[date.getDay()] ?? 'none yet';
}

/**
 * The weekly report's lines for a stored record.
 *
 * Invariants: pure and never throws; reads only its argument; a missing record reads as an
 * empty one (every line shows 0, the busiest day "none yet"); the minutes are
 * `floor(total seconds / 60)` of the whole week, and the counts are the week's sums;
 * the busiest day is the weekday of the day with the most viewing time.
 */
export function weekView(week: readonly DayRecord[] | undefined): WeekView {
  const totals = weekTotals(week ?? []);
  return {
    feeds: `Time on feeds: ${minutesText(totals.passiveSeconds)}`,
    videos: `Time on chosen videos: ${minutesText(totals.intentionalSeconds)}`,
    offAir: `Times off the air: ${String(totals.zeroCount)}`,
    focus: `Focus sessions completed: ${String(totals.focusCount)}`,
    busiest: `Busiest day: ${weekdayName(totals.busiestDay)}`,
  };
}
