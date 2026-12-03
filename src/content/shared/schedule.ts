/**
 * The Schedules: pure, seeded answers to "is this intermittent element showing now?".
 *
 * Every slot boundary and every run boundary is a whole number of milliseconds, so run
 * lengths computed by subtracting boundaries are exact for times up to 2^53 ms.
 */

/** The shortest on or off run any Schedule produces, in milliseconds. */
export const MIN_RUN_MS = 500;

/** How long one roll lasts, in milliseconds. */
export const ROLL_MS = 1400;

/** The figure slot length, in milliseconds. Each slot holds at most one figure. */
export const FIGURE_SLOT_MS = 30_000;

/** How long the figure shows, in milliseconds. */
export const FIGURE_MS = 250;

/** The time between Noise_Frames, in milliseconds. 12 × 84 = 1008 > 1000. */
export const NOISE_TICK_MS = 84;

/** The highest roll rate, in rolls per minute, so a roll slot is at least 10 000 ms. */
const MAX_ROLLS_PER_MINUTE = 6;

/** The highest figure rate, in appearances per minute, so the slot chance is at most 1. */
const MAX_FIGURES_PER_MINUTE = 2;

/** The part of a figure slot a figure may start in: 30 000 − 15 250 = 14 750 ms. */
const FIGURE_START_SPAN_MS = FIGURE_SLOT_MS - 15_250;

/**
 * The longest slot any Schedule uses. A parameter so close to 0 (or a share so close to 1)
 * that it would need a longer slot is treated as exactly 0 (or 1).
 */
const MAX_SLOT_MS = 2 ** 40;

const TWO_POW_32 = 4_294_967_296;

/** One run of a Schedule: showing or not over `[startMs, endMs)`. */
export interface ScheduleRun {
  readonly startMs: number;
  readonly endMs: number;
  readonly showing: boolean;
}

/** One 32-bit word folded into a murmur3-style running hash. */
function mixWord(hash: number, word: number): number {
  let k = Math.imul(word, 0xcc9e2d51);
  k = (k << 15) | (k >>> 17);
  k = Math.imul(k, 0x1b873593);
  let h = hash ^ k;
  h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
}

/** The murmur3 finaliser: spreads every input bit over the output. */
function finalMix(hash: number): number {
  let h = hash ^ (hash >>> 16);
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** The low 32 bits of a number's integer part (0 for non-finite values). */
function lowWord(value: number): number {
  return value >>> 0;
}

/** The next 32 bits of a number's integer part (0 for non-finite values). */
function highWord(value: number): number {
  return Math.floor(value / TWO_POW_32) >>> 0;
}

/**
 * Mixes a Seed and one or two numbers into a 32-bit hash.
 *
 * Invariants: pure and never throws; uses only integer and bitwise arithmetic (no random
 * source); returns an integer in 0..2^32 − 1; the same arguments always give the same
 * value; `b` omitted equals `b` = 0. Each argument contributes the low 64 bits of its
 * integer part, so slot indices above 2^32 still hash differently; NaN and ±Infinity
 * count as 0.
 */
export function hash32(seed: number, a: number, b = 0): number {
  let h = lowWord(seed);
  h = mixWord(h, lowWord(a));
  h = mixWord(h, highWord(a));
  h = mixWord(h, lowWord(b));
  h = mixWord(h, highWord(b));
  return finalMix(h ^ 16);
}

/**
 * The hash as a fraction.
 *
 * Invariants: pure and never throws; equals `hash32(seed, a, b) / 2^32`, so it is in
 * [0, 1) and the same arguments always give the same value.
 */
export function unit(seed: number, a: number, b = 0): number {
  return hash32(seed, a, b) / TWO_POW_32;
}

/** A time as the Schedules read it: below 0 counts as 0. Assumes a finite input. */
function clampTime(nowMs: number): number {
  return Math.max(0, nowMs);
}

/** The slot holding `t` (finite, at least 0) for an integer slot length. */
function slotOf(t: number, periodMs: number): number {
  let k = Math.floor(t / periodMs);
  if (k * periodMs > t) k -= 1;
  else if ((k + 1) * periodMs <= t) k += 1;
  return k;
}

/** A run range with negatives counted as 0, or null when it is unusable. */
function normaliseRange(fromMs: number, toMs: number): { from: number; to: number } | null {
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return null;
  const from = clampTime(fromMs);
  const to = clampTime(toMs);
  return from <= to ? { from, to } : null;
}

/**
 * Builds the runs over the closed range `[from, to]` from the state function and every
 * time the state may change (ascending). Only real changes split runs.
 */
function buildRuns(
  at: (t: number) => boolean,
  edges: readonly number[],
  from: number,
  to: number,
): ScheduleRun[] {
  const runs: ScheduleRun[] = [];
  let startMs = from;
  let showing = at(from);
  for (const edge of edges) {
    if (edge <= from || edge > to) continue;
    const next = at(edge);
    if (next === showing) continue;
    runs.push({ startMs, endMs: edge, showing });
    startMs = edge;
    showing = next;
  }
  runs.push({ startMs, endMs: to, showing });
  return runs;
}

type DutyPlan =
  | { readonly kind: 'constant'; readonly showing: boolean }
  | { readonly kind: 'slots'; readonly periodMs: number; readonly showMs: number };

/**
 * The duty slot length and showing length. The slot is long enough that its shorter part
 * is at least MIN_RUN_MS; both lengths are whole milliseconds.
 */
function dutyPlan(share: number, basePeriodMs: number): DutyPlan {
  if (!Number.isFinite(share) || !Number.isFinite(basePeriodMs) || share <= 0) {
    return { kind: 'constant', showing: false };
  }
  if (share >= 1) return { kind: 'constant', showing: true };
  const shorter = Math.min(share, 1 - share);
  const periodMs = Math.max(Math.ceil(basePeriodMs), Math.ceil(MIN_RUN_MS / shorter));
  if (!(periodMs <= MAX_SLOT_MS)) return { kind: 'constant', showing: share > 0.5 };
  // periodMs ≥ 2 × MIN_RUN_MS because shorter ≤ 0.5, so the clamp range is never empty.
  const rounded = Math.round(share * periodMs);
  const showMs = Math.min(periodMs - MIN_RUN_MS, Math.max(MIN_RUN_MS, rounded));
  return { kind: 'slots', periodMs, showMs };
}

/** The showing interval of duty slot `k`: at its start or at its end, chosen by the hash. */
function dutyInterval(
  seed: number,
  k: number,
  periodMs: number,
  showMs: number,
): { start: number; end: number } {
  const slotStart = k * periodMs;
  if ((hash32(seed, k) & 1) === 0) return { start: slotStart, end: slotStart + showMs };
  return { start: slotStart + periodMs - showMs, end: slotStart + periodMs };
}

function dutyAt(seed: number, periodMs: number, showMs: number, t: number): boolean {
  const { start, end } = dutyInterval(seed, slotOf(t, periodMs), periodMs, showMs);
  return t >= start && t < end;
}

/**
 * Static and Searching_Panel: whether the element shows at `nowMs`.
 *
 * Invariants: pure and never throws; the same arguments always give the same answer.
 * Not showing for a `share` of 0 or less, or a non-finite `share`, `basePeriodMs` or
 * `nowMs`; always showing for a `share` of 1 or more; times below 0 count as 0.
 * Otherwise time is cut into whole-millisecond slots of
 * `P = max(ceil(basePeriodMs), ceil(MIN_RUN_MS / min(share, 1 − share)))`, and each slot
 * shows for `round(share × P)` ms (kept within MIN_RUN_MS..P − MIN_RUN_MS) either at its
 * start or at its end, chosen by `hash32(seed, k)`. Every showing or hidden run therefore
 * lasts at least MIN_RUN_MS, also across slot edges, where runs can only merge, so any
 * closed 1000 ms window holds at most 3 changes. With `basePeriodMs` 2000, the showing
 * time over any 60 000 ms window is within 0.05 × 60 000 ms of `share × 60 000`.
 */
export function dutySchedule(
  seed: number,
  share: number,
  nowMs: number,
  basePeriodMs: number,
): boolean {
  if (!Number.isFinite(nowMs)) return false;
  const plan = dutyPlan(share, basePeriodMs);
  if (plan.kind === 'constant') return plan.showing;
  return dutyAt(seed, plan.periodMs, plan.showMs, clampTime(nowMs));
}

/**
 * The runs `dutySchedule` makes over the closed range `[fromMs, toMs]`.
 *
 * Invariants: pure and never throws. Returns `[]` when either end is non-finite or
 * `fromMs > toMs` (after counting times below 0 as 0). Otherwise the runs are in time
 * order, the first starts at `fromMs`, the last ends at `toMs`, each run's end is the next
 * run's start, neighbouring runs differ in `showing`, and `showing` equals
 * `dutySchedule(seed, share, startMs, basePeriodMs)`. Only the first run's start and the
 * last run's end are cut by the range; every other boundary is a real change, so every
 * run except the first and last lasts at least MIN_RUN_MS. The last run has zero length
 * when a change falls exactly at `toMs`. The cost is proportional to the number of slots
 * in the range.
 */
export function dutyRuns(
  seed: number,
  share: number,
  basePeriodMs: number,
  fromMs: number,
  toMs: number,
): readonly ScheduleRun[] {
  const range = normaliseRange(fromMs, toMs);
  if (range === null) return [];
  const { from, to } = range;
  const plan = dutyPlan(share, basePeriodMs);
  if (plan.kind === 'constant') return [{ startMs: from, endMs: to, showing: plan.showing }];
  const { periodMs, showMs } = plan;
  const edges: number[] = [];
  for (let k = slotOf(from, periodMs); k <= slotOf(to, periodMs); k += 1) {
    const { start, end } = dutyInterval(seed, k, periodMs, showMs);
    edges.push(k * periodMs, start === k * periodMs ? end : start);
  }
  return buildRuns((t) => dutyAt(seed, periodMs, showMs, t), edges, from, to);
}

/** The roll slot length in whole milliseconds, or null when there are no rolls. */
function rollSlotMs(rollsPerMinute: number): number | null {
  if (!Number.isFinite(rollsPerMinute) || rollsPerMinute <= 0) return null;
  const slotMs = Math.ceil(60_000 / Math.min(rollsPerMinute, MAX_ROLLS_PER_MINUTE));
  return slotMs <= MAX_SLOT_MS ? slotMs : null;
}

/** The start of the roll in slot `k`. */
function rollStart(seed: number, k: number, slotMs: number): number {
  return k * slotMs + Math.floor(unit(seed, k) * (slotMs - ROLL_MS - MIN_RUN_MS));
}

function rollAt(seed: number, slotMs: number, t: number): number | null {
  const start = rollStart(seed, slotOf(t, slotMs), slotMs);
  return t >= start && t < start + ROLL_MS ? (t - start) / ROLL_MS : null;
}

/**
 * Roll: null when not rolling at `nowMs`, else the progress through the roll, in [0, 1).
 *
 * Invariants: pure and never throws; the same arguments always give the same answer.
 * Null for a rate of 0 or less, or a non-finite rate or time; times below 0 count as 0;
 * rates above 6 count as 6. Time is cut into slots of `ceil(60 000 / rollsPerMinute)` ms
 * (at least 10 000), and slot `k` holds exactly one roll lasting ROLL_MS, starting at
 * `floor(unit(seed, k) × (slot − ROLL_MS − MIN_RUN_MS))` into the slot. Rolls never overlap
 * and more than MIN_RUN_MS separates any two, so any closed 1000 ms window holds at most
 * 2 changes. Progress rises linearly from 0 at the roll start.
 */
export function rollSchedule(seed: number, rollsPerMinute: number, nowMs: number): number | null {
  if (!Number.isFinite(nowMs)) return null;
  const slotMs = rollSlotMs(rollsPerMinute);
  if (slotMs === null) return null;
  return rollAt(seed, slotMs, clampTime(nowMs));
}

/**
 * The runs `rollSchedule` makes over the closed range `[fromMs, toMs]`; `showing` means
 * rolling.
 *
 * Invariants: as for `dutyRuns`, with `showing` equal to
 * `rollSchedule(seed, rollsPerMinute, startMs) !== null`. Every rolling run except the
 * first and last lasts exactly ROLL_MS, and every hidden run except the first and last
 * lasts more than MIN_RUN_MS.
 */
export function rollRuns(
  seed: number,
  rollsPerMinute: number,
  fromMs: number,
  toMs: number,
): readonly ScheduleRun[] {
  const range = normaliseRange(fromMs, toMs);
  if (range === null) return [];
  const { from, to } = range;
  const slotMs = rollSlotMs(rollsPerMinute);
  if (slotMs === null) return [{ startMs: from, endMs: to, showing: false }];
  const edges: number[] = [];
  for (let k = slotOf(from, slotMs); k <= slotOf(to, slotMs); k += 1) {
    const start = rollStart(seed, k, slotMs);
    edges.push(start, start + ROLL_MS);
  }
  return buildRuns((t) => rollAt(seed, slotMs, t) !== null, edges, from, to);
}

/** The slot chance of a figure, or null when there are no figures. */
function figureChance(perMinute: number): number | null {
  if (!Number.isFinite(perMinute) || perMinute <= 0) return null;
  return Math.min(perMinute, MAX_FIGURES_PER_MINUTE) / 2;
}

/** The start of the figure in slot `k`, or null when the slot holds none. */
function figureStart(seed: number, k: number, chance: number): number | null {
  if (unit(seed, k, 1) >= chance) return null;
  return k * FIGURE_SLOT_MS + Math.floor(unit(seed, k, 2) * FIGURE_START_SPAN_MS);
}

function figureAt(seed: number, chance: number, t: number): boolean {
  const start = figureStart(seed, slotOf(t, FIGURE_SLOT_MS), chance);
  return start !== null && t >= start && t < start + FIGURE_MS;
}

/**
 * Figure: whether the figure shows in the static at `nowMs`.
 *
 * Invariants: pure and never throws; the same arguments always give the same answer.
 * Not showing for a rate of 0 or less, or a non-finite rate or time; times below 0 count
 * as 0; rates above 2 count as 2. Slots are FIGURE_SLOT_MS long; slot `k` holds one figure
 * when `unit(seed, k, 1) < perMinute / 2`, starting
 * `floor(unit(seed, k, 2) × (FIGURE_SLOT_MS − 15 250))` into the slot and lasting
 * FIGURE_MS. Any two figure starts are therefore at least 15 000 ms apart, and on average
 * `perMinute` figures fall in each minute.
 */
export function figureSchedule(seed: number, perMinute: number, nowMs: number): boolean {
  if (!Number.isFinite(nowMs)) return false;
  const chance = figureChance(perMinute);
  if (chance === null) return false;
  return figureAt(seed, chance, clampTime(nowMs));
}

/**
 * The runs `figureSchedule` makes over the closed range `[fromMs, toMs]`.
 *
 * Invariants: as for `dutyRuns`, with `showing` equal to
 * `figureSchedule(seed, perMinute, startMs)`. Every showing run lasts at most FIGURE_MS
 * (exactly FIGURE_MS unless cut by the range), and the starts of any two showing runs
 * not cut by the range are at least 15 000 ms apart.
 */
export function figureRuns(
  seed: number,
  perMinute: number,
  fromMs: number,
  toMs: number,
): readonly ScheduleRun[] {
  const range = normaliseRange(fromMs, toMs);
  if (range === null) return [];
  const { from, to } = range;
  const chance = figureChance(perMinute);
  if (chance === null) return [{ startMs: from, endMs: to, showing: false }];
  const edges: number[] = [];
  for (let k = slotOf(from, FIGURE_SLOT_MS); k <= slotOf(to, FIGURE_SLOT_MS); k += 1) {
    const start = figureStart(seed, k, chance);
    if (start !== null) edges.push(start, start + FIGURE_MS);
  }
  return buildRuns((t) => figureAt(seed, chance, t), edges, from, to);
}

/**
 * The Noise_Frame index at `nowMs`: a new frame is drawn only when it changes.
 *
 * Invariants: pure and never throws; returns `floor(nowMs / NOISE_TICK_MS)`, a whole
 * number at least 0; never falls as time rises; times below 0 and non-finite times give 0.
 * It takes at most 13 distinct values on any closed 1000 ms window, so at most 12 new
 * frames are drawn in it.
 */
export function noiseTick(nowMs: number): number {
  if (!Number.isFinite(nowMs)) return 0;
  return Math.floor(clampTime(nowMs) / NOISE_TICK_MS);
}
