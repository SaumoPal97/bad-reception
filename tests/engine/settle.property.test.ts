import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { FocusSession } from '../../src/engine/focus';
import { STALE_LIMIT_MS, effectiveTime, settle } from '../../src/engine/settle';
import { advanceSignal } from '../../src/engine/signal';
import {
  activeConfig,
  type Settings,
  type StoredState,
  type TabEntry,
} from '../../src/engine/state';
import {
  PROPERTY_RUNS,
  WEEK_MS,
  clockArb,
  clockNearArb,
  settingsArb,
  storedStateArb,
  validConfigArb,
} from './arbitraries';

const TOLERANCE = 1e-9;
const runs = { numRuns: PROPERTY_RUNS };

/*
 * Clock domain for the signal comparison.
 *
 * Settling to t1 first adds one split at t1, so a part from p to b becomes
 * (t1 - p) + (b - t1) instead of (b - p). For doubles in one binade those
 * differences are exact, and the two paths differ only by rounding in the rate
 * arithmetic (about 1e-14). For arbitrary doubles of very different size (for
 * example settledAtMs = 0.1 and t1 = 5e12) a subtraction rounds by up to half
 * an ulp of the clock (about 5e-4 ms near 5e12), and the demo multiplier and
 * rate turn that into far more than the 1e-9 Tolerance. Real clock readings
 * are integer milliseconds near 1.7e12, so the signal is compared for states
 * and clocks inside [2^40, 2^41) ms (late 2004 to late 2039), where every time
 * the Settler subtracts is a multiple of 2^-12 ms and every difference is exact.
 * The exact-equality part of the property (every field except signal) is
 * checked separately over all finite clocks and every state from storedStateArb.
 *
 * Non-finite clocks are excluded from both tests. A NaN or infinite reading
 * counts as no time (Effective_Time is settledAtMs), so with t1 finite and
 * later than settledAtMs and t2 = +Infinity, one step stays at settledAtMs
 * while two steps stay at t1. That is the Effective_Time rule, not a fault.
 */
const EXACT_MIN_MS = 2 ** 40;
const EXACT_MAX_MS = 2 ** 41;
const REALISTIC_MIN_MS = 1_600_000_000_000;
const REALISTIC_MAX_MS = 2_000_000_000_000;

/** The moments where the Settler may split: settledAtMs, each stale-limit end, the Session_End. */
function splitPoints(state: StoredState): number[] {
  const points = [state.settledAtMs];
  for (const entry of Object.values(state.tabs)) {
    points.push(entry.lastReportMs + STALE_LIMIT_MS);
  }
  if (state.focus !== null) {
    points.push(state.focus.startedAtMs + state.focus.lengthMs);
  }
  return points;
}

/**
 * A finite clock reading near a state: exactly at a split point (so t1 can
 * land on a stale-limit end or the Session_End), a little or a lot later, or a
 * backward jump of up to a week.
 */
function clockAround(state: StoredState): fc.Arbitrary<number> {
  const base = state.settledAtMs;
  return fc.oneof(
    fc.constantFrom(...splitPoints(state)),
    fc.integer({ min: 0, max: 3_600_000 }).map((deltaMs) => base + deltaMs),
    fc.double({ min: 0, max: 120_000, noNaN: true }).map((deltaMs) => base + deltaMs),
    fc.double({ min: 0, max: 2 * WEEK_MS, noNaN: true }).map((deltaMs) => base + deltaMs),
    fc.double({ min: 0, max: WEEK_MS, noNaN: true }).map((deltaMs) => base - deltaMs),
  );
}

interface TwoClocks {
  readonly state: StoredState;
  readonly t1: number;
  readonly t2: number;
}

function ordered(state: StoredState, a: number, b: number): TwoClocks {
  return a <= b ? { state, t1: a, t2: b } : { state, t1: b, t2: a };
}

function isRealistic(state: StoredState): boolean {
  return state.settledAtMs >= REALISTIC_MIN_MS && state.settledAtMs <= REALISTIC_MAX_MS;
}

const realisticStateArb = storedStateArb.filter(isRealistic);

/** A state with realistic clock readings and two clocks t1 <= t2 around it. */
const realisticCaseArb: fc.Arbitrary<TwoClocks> = realisticStateArb.chain((state) => {
  const clock = clockAround(state);
  return fc.tuple(clock, clock).map(([a, b]) => ordered(state, a, b));
});

/** Any state and two finite clocks t1 <= t2, near the state or anywhere. */
const anyCaseArb: fc.Arbitrary<TwoClocks> = storedStateArb.chain((state) => {
  const clock = fc.oneof(clockAround(state), clockArb.filter(Number.isFinite));
  return fc.tuple(clock, clock).map(([a, b]) => ordered(state, a, b));
});

function inExactRange(ms: number): boolean {
  return ms >= EXACT_MIN_MS && ms < EXACT_MAX_MS;
}

function expectEqualApartFromSignal(two: StoredState, one: StoredState): void {
  expect(two.version).toBe(one.version);
  expect(two.settledAtMs).toBe(one.settledAtMs);
  expect(two.tabs).toEqual(one.tabs);
  expect(two.focus).toEqual(one.focus);
  expect(two.focusAbandonedBy).toBe(one.focusAbandonedBy);
  expect(two.settings).toBe(one.settings);
  expect(Object.keys(two).sort()).toEqual(Object.keys(one).sort());
}

/*
 * Property 3 cases: one Tab_Entry that last reported ageMs before settledAtMs
 * (so its Viewing_Window may still be open, end exactly at settledAtMs, or have
 * ended long before), and a clock reading from a backward jump up to ten years
 * later, plus NaN and infinities (which count as no time).
 *
 * A running session is replaced by null: its Session_End adds a split and a
 * bonus, which Property 3 does not describe. A completed or abandoned session is
 * kept, because the Settler leaves it alone. Demo mode is on in about half the
 * cases (settingsArb), so the reference below checks that the window end is
 * real time: it splits at lastReportMs + STALE_LIMIT_MS and lets advanceSignal
 * scale only the step.
 *
 * The reference makes the same subtractions as the Settler (window end minus
 * settledAtMs, Effective_Time minus window end) and the same advanceSignal
 * call for the viewing part, which is at most 25 s of real time and so never
 * reaches the engine's 365-day cap even at the 10000x multiplier. The signals
 * therefore agree exactly for any finite clocks, and the wide timeMsArb range is
 * safe here. The engine Tolerance is still used, as the design states it.
 */
const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

interface SilentTabCase {
  readonly state: StoredState;
  readonly entry: TabEntry;
  readonly nowMs: number;
}

/** How long before settledAtMs the only tab last reported, with the stale-limit edges. */
const silentAgeMsArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1, 10_000, 24_999, 25_000, 25_001),
  fc.integer({ min: 0, max: 60_000 }),
  fc.double({ min: 0, max: WEEK_MS, noNaN: true }),
);

const tabContextArb: fc.Arbitrary<TabEntry['context']> = fc.constantFrom(
  ...(['passive', 'intentional'] as const),
);

/** A clock at or near the window end, short and very long gaps, backward jumps, non-finite. */
function silentClockArb(settledAtMs: number, windowEndMs: number): fc.Arbitrary<number> {
  return fc.oneof(
    fc.constantFrom(settledAtMs, windowEndMs - 1, windowEndMs, windowEndMs + 1),
    fc.integer({ min: 0, max: 120_000 }).map((deltaMs) => settledAtMs + deltaMs),
    fc.double({ min: 0, max: 2 * WEEK_MS, noNaN: true }).map((deltaMs) => settledAtMs + deltaMs),
    fc.double({ min: 0, max: 10 * YEAR_MS, noNaN: true }).map((deltaMs) => settledAtMs + deltaMs),
    fc.double({ min: 0, max: WEEK_MS, noNaN: true }).map((deltaMs) => settledAtMs - deltaMs),
    fc.constantFrom(NaN, Infinity, -Infinity),
  );
}

function withoutRunningFocus(focus: FocusSession | null): FocusSession | null {
  return focus !== null && focus.status === 'running' ? null : focus;
}

/** A state from stateArb with exactly one Tab_Entry and no running session, plus a clock. */
function silentTabCaseArb(stateArb: fc.Arbitrary<StoredState>): fc.Arbitrary<SilentTabCase> {
  return fc
    .record({ base: stateArb, context: tabContextArb, ageMs: silentAgeMsArb })
    .chain(({ base, context, ageMs }) => {
      const entry: TabEntry = { context, lastReportMs: base.settledAtMs - ageMs };
      const state: StoredState = {
        ...base,
        tabs: { '1': entry },
        focus: withoutRunningFocus(base.focus),
      };
      const windowEndMs = entry.lastReportMs + STALE_LIMIT_MS;
      const clock = silentClockArb(state.settledAtMs, windowEndMs);
      return clock.map((nowMs) => ({ state, entry, nowMs }));
    });
}

/**
 * Valid settings whose Active_Config refills nothing while away, so the settled
 * signal shows exactly how long the Settler applied the viewing context.
 */
const noRefillSettingsArb: fc.Arbitrary<Settings> = fc
  .record({ settings: settingsArb, config: validConfigArb })
  .map(({ settings, config }) => ({
    ...settings,
    rateOverrides: { ...config, awayRefillPerMinute: 0 },
  }));

const noRefillStateArb: fc.Arbitrary<StoredState> = fc
  .record({ base: storedStateArb, settings: noRefillSettingsArb })
  .map(({ base, settings }) => ({ ...base, settings }));

interface ViewingSplit {
  /** Viewing time: max(0, min(T, L + STALE_LIMIT_MS) - settledAtMs). */
  readonly viewMs: number;
  /** Where the away part starts: the later of settledAtMs and the viewing end. */
  readonly awayStartMs: number;
}

function viewingSplit(state: StoredState, entry: TabEntry, effectiveMs: number): ViewingSplit {
  const viewEndMs = Math.min(effectiveMs, entry.lastReportMs + STALE_LIMIT_MS);
  return {
    viewMs: Math.max(0, viewEndMs - state.settledAtMs),
    awayStartMs: Math.max(state.settledAtMs, viewEndMs),
  };
}

/*
 * Property 4 cases. A Viewing_Window runs from settledAtMs to the earlier of the
 * Effective_Time and lastReportMs + STALE_LIMIT_MS, so every window is empty in
 * two situations, and each gets one test:
 * - every Tab_Entry is stale at settledAtMs (or there are none), for any clock;
 * - any tabs at all, with a clock that lets no time pass (NaN, infinities, a
 *   backward jump or settledAtMs itself), so the Effective_Time is settledAtMs.
 *
 * Why the signal cannot fall here: every window end is at or before
 * settledAtMs, so it is never a split point, and combinedContextAt counts no
 * entry at any moment from settledAtMs on, so every part is 'away'. An away
 * step adds awayRefillPerMinute * minutes, which is at least 0 for any valid
 * Active_Config, demo multiplier or gap length, and past the 365-day cap the
 * Settler adds capStep * (scaledMs / cap) with capStep >= 0 (an Infinity gap
 * gives Infinity, then clamps to 100). The only other change is a completed
 * focus session, which adds focusBonus >= 0. A running session is kept so its
 * Session_End can fall before, at or inside the interval. Rounding of s + d
 * with d >= 0 never gives less than s, so the check is exact, with no Tolerance.
 */

/** Replaces -0 with 0, as repairState does. */
function withoutNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/** True when the entry's Viewing_Window is empty, by the same sum the Settler computes. */
function isStaleAt(entry: TabEntry, settledAtMs: number): boolean {
  return entry.lastReportMs + STALE_LIMIT_MS <= settledAtMs;
}

/** How far past its stale limit a stale tab is at settledAtMs: at it, just past, or long past. */
const staleExtraMsArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1),
  fc.double({ min: 0, max: 60_000, noNaN: true }),
  fc.double({ min: 0, max: WEEK_MS, noNaN: true }),
);

/**
 * A state from storedStateArb with every Tab_Entry moved back to at least the
 * stale limit before settledAtMs. An entry whose sum still rounds past
 * settledAtMs (possible for tiny or huge times) is dropped, because its window
 * is not empty.
 */
const staleTabsStateArb: fc.Arbitrary<StoredState> = storedStateArb.chain((base) => {
  const entries = Object.entries(base.tabs);
  const extrasArb = fc.array(staleExtraMsArb, {
    minLength: entries.length,
    maxLength: entries.length,
  });
  return extrasArb.map((extras): StoredState => {
    const tabs: { [tabId: string]: TabEntry } = {};
    entries.forEach(([tabId, entry], index) => {
      const extraMs = extras[index] ?? 0;
      const lastReportMs = withoutNegativeZero(base.settledAtMs - STALE_LIMIT_MS - extraMs);
      const stale: TabEntry = { context: entry.context, lastReportMs };
      if (isStaleAt(stale, base.settledAtMs)) {
        tabs[tabId] = stale;
      }
    });
    return { ...base, tabs };
  });
});

const noTabsArb = storedStateArb.map((s): StoredState => ({ ...s, tabs: {} }));

interface ClockCase {
  readonly state: StoredState;
  readonly nowMs: number;
}

/**
 * Any clock reading for a state: near it (including backward and non-finite),
 * anywhere (clockArb, up to Number.MAX_VALUE), exactly at a split point or the
 * Session_End, and gaps of up to ten years, well past the 365-day cap.
 */
function anyClockFor(state: StoredState): fc.Arbitrary<number> {
  const base = state.settledAtMs;
  return fc.oneof(
    clockNearArb(base),
    clockArb,
    fc.constantFrom(...splitPoints(state)),
    fc.double({ min: 0, max: 10 * YEAR_MS, noNaN: true }).map((deltaMs) => base + deltaMs),
  );
}

const noViewingStateArb: fc.Arbitrary<StoredState> = fc.oneof(staleTabsStateArb, noTabsArb);

const noViewingCaseArb: fc.Arbitrary<ClockCase> = noViewingStateArb.chain((state) =>
  anyClockFor(state).map((nowMs) => ({ state, nowMs })),
);

/** A clock reading whose Effective_Time is settledAtMs: equal, earlier, or not finite. */
function noTimeClockFor(state: StoredState): fc.Arbitrary<number> {
  const base = state.settledAtMs;
  return fc.oneof(
    fc.constantFrom(base, NaN, Infinity, -Infinity, -Number.MAX_VALUE),
    fc.double({ min: 0, max: WEEK_MS, noNaN: true }).map((deltaMs) => base - deltaMs),
  );
}

const noTimeCaseArb: fc.Arbitrary<ClockCase> = storedStateArb.chain((state) =>
  noTimeClockFor(state).map((nowMs) => ({ state, nowMs })),
);

/*
 * Property 5 cases. The added passive Tab_Entry P has lastReportMs L no greater
 * than settledAtMs, so its Viewing_Window is [settledAtMs, L + STALE_LIMIT_MS)
 * (empty when L + STALE_LIMIT_MS <= settledAtMs). Why the signal cannot end
 * higher, in exact arithmetic:
 * - Settling the state without P at the split points of the state with P (its
 *   own splits plus L + STALE_LIMIT_MS) gives the same signal: within one
 *   context, two clamped steps equal one step over the sum, and past the
 *   365-day cap an away part continues the same linear step. The extra split
 *   never moves the focus completion, because the Session_End is already a
 *   split point of both states, and a session completes at the same moment.
 * - On each part the context with P is 'passive' where P counts and otherwise
 *   the same as without P. A passive step is at most an intentional or away
 *   step from the same signal (passive drains strictly faster), and every step
 *   and the bonus min(100, s + focusBonus) are non-decreasing in s, so by
 *   induction over the parts the signal with P is never above the signal
 *   without it. Adding a Tab_Entry is not a report event, so a running session
 *   is not abandoned: both runs get the bonus at the same moment.
 * Floating point: the extra split turns one part length (b - a) into (p - a)
 * and (b - p), and the two runs round their rate arithmetic differently, so the
 * check allows the engine Tolerance. As in Property 2, the subtractions are
 * exact only when every time involved is in [2^40, 2^41) ms, so the comparison
 * is made there (non-finite clocks, which let no time pass, are kept).
 */
interface AddedViewerCase {
  readonly state: StoredState;
  readonly withViewer: StoredState;
  readonly nowMs: number;
}

/** A tab id past 2^32: not an array index, so object keys like it keep insertion order. */
const largeTabIdArb: fc.Arbitrary<string> = fc
  .integer({ min: 2 ** 32, max: Number.MAX_SAFE_INTEGER })
  .map(String);

/** A tab id: small, any 31-bit, or past 2^32. */
const newTabIdArb: fc.Arbitrary<string> = fc.oneof(
  fc.nat({ max: 40 }).map(String),
  fc.nat().map(String),
  largeTabIdArb,
);

/** A state, the same state with one extra passive Tab_Entry for a new tab id, and a clock. */
const addedViewerCaseArb: fc.Arbitrary<AddedViewerCase> = fc
  .record({ state: realisticStateArb, tabId: newTabIdArb, ageMs: silentAgeMsArb })
  .filter(({ state, tabId }) => !Object.hasOwn(state.tabs, tabId))
  .chain(({ state, tabId, ageMs }) => {
    const entry: TabEntry = {
      context: 'passive',
      lastReportMs: withoutNegativeZero(state.settledAtMs - ageMs),
    };
    const withViewer: StoredState = { ...state, tabs: { ...state.tabs, [tabId]: entry } };
    const clock = fc.oneof(clockAround(withViewer), fc.constantFrom(NaN, Infinity, -Infinity));
    return clock.map((nowMs) => ({ state, withViewer, nowMs }));
  });

/*
 * Order cases. Tab ids are canonical decimal strings, and JavaScript lists keys
 * that are array indices (below 2^32 - 1) in ascending numeric order whatever
 * the insertion order, so reordering only the small ids from storedStateArb
 * would not change how the Settler sees them. Extra tabs with ids past 2^32 are
 * listed in insertion order, so shuffling them really changes the order that
 * Object.values returns.
 */
interface ReorderedCase {
  readonly listed: StoredState;
  readonly reordered: StoredState;
  readonly nowMs: number;
}

type TabPair = readonly [string, TabEntry];

function tabsInOrder(pairs: readonly TabPair[]): { [tabId: string]: TabEntry } {
  const tabs: { [tabId: string]: TabEntry } = {};
  for (const [tabId, entry] of pairs) {
    tabs[tabId] = entry;
  }
  return tabs;
}

interface LargeTabSeed {
  readonly tabId: string;
  readonly context: TabEntry['context'];
  readonly ageMs: number;
}

const largeTabSeedArb: fc.Arbitrary<LargeTabSeed> = fc.record({
  tabId: largeTabIdArb,
  context: tabContextArb,
  ageMs: silentAgeMsArb,
});

function seedPair(seed: LargeTabSeed, settledAtMs: number): TabPair {
  const entry: TabEntry = {
    context: seed.context,
    lastReportMs: withoutNegativeZero(settledAtMs - seed.ageMs),
  };
  return [seed.tabId, entry];
}

const largeTabSeedsArb: fc.Arbitrary<LargeTabSeed[]> = fc.uniqueArray(largeTabSeedArb, {
  selector: (seed) => seed.tabId,
  maxLength: 6,
});

const reorderedCaseArb: fc.Arbitrary<ReorderedCase> = fc
  .record({ base: storedStateArb, seeds: largeTabSeedsArb })
  .chain(({ base, seeds }) => {
    const pairs: TabPair[] = [
      ...Object.entries(base.tabs),
      ...seeds.map((seed) => seedPair(seed, base.settledAtMs)),
    ];
    const listed: StoredState = { ...base, tabs: tabsInOrder(pairs) };
    return fc
      .record({
        order: fc.shuffledSubarray(pairs, { minLength: pairs.length, maxLength: pairs.length }),
        nowMs: anyClockFor(listed),
      })
      .map(({ order, nowMs }) => ({
        listed,
        reordered: { ...base, tabs: tabsInOrder(order) },
        nowMs,
      }));
  });

describe('settle properties', () => {
  // Feature: extension-shell, Property 2: Settling in two steps equals settling in one
  // Validates: Requirements 3.1, 3.2, 3.7
  it('Property 2: settling in two steps equals settling in one', () => {
    fc.assert(
      fc.property(realisticCaseArb, ({ state, t1, t2 }) => {
        // Guard for the exact-subtraction domain described at the top of the file.
        fc.pre([t1, t2, ...splitPoints(state)].every(inExactRange));

        const one = settle(state, t2);
        const two = settle(settle(state, t1), t2);

        expect(Math.abs(two.signal - one.signal)).toBeLessThanOrEqual(TOLERANCE);
        expectEqualApartFromSignal(two, one);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 2: Settling in two steps equals settling in one
  // (every field except signal is exactly equal for any state and finite clocks)
  // Validates: Requirements 3.1, 3.2, 3.7
  it('Property 2: two-step settling keeps every other field exactly equal', () => {
    fc.assert(
      fc.property(anyCaseArb, ({ state, t1, t2 }) => {
        const one = settle(state, t2);
        const two = settle(settle(state, t1), t2);

        expectEqualApartFromSignal(two, one);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 3: A silent tab drains for at most the stale limit
  // (with no away refill, the settled signal is one viewing step of exactly
  // max(0, min(T, L + STALE_LIMIT_MS) - settledAtMs), however large T is)
  // Validates: Requirements 5.1, 5.2, 5.3, 5.4
  it('Property 3: a silent tab is counted as viewing only until its stale limit', () => {
    fc.assert(
      fc.property(silentTabCaseArb(noRefillStateArb), ({ state, entry, nowMs }) => {
        const config = activeConfig(state.settings);
        // Guard: the overrides took effect, so away time leaves the signal unchanged.
        expect(config.awayRefillPerMinute).toBe(0);

        const effectiveMs = effectiveTime(state, nowMs);
        const { viewMs } = viewingSplit(state, entry, effectiveMs);
        const expected = advanceSignal(
          {
            signal: state.signal,
            context: entry.context,
            elapsedMs: viewMs,
            demoMode: state.settings.demoMode,
          },
          config,
        );

        const settled = settle(state, nowMs);
        expect(settled.settledAtMs).toBe(effectiveMs);
        expect(Math.abs(settled.signal - expected)).toBeLessThanOrEqual(TOLERANCE);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 3: A silent tab drains for at most the stale limit
  // (with any rates, the result is the viewing step over the window followed by
  // away for the rest of the gap)
  // Validates: Requirements 5.1, 5.2, 5.3, 5.4
  it('Property 3: past the stale limit a silent tab gives away time for the rest', () => {
    fc.assert(
      fc.property(silentTabCaseArb(storedStateArb), ({ state, entry, nowMs }) => {
        const config = activeConfig(state.settings);
        const effectiveMs = effectiveTime(state, nowMs);
        const { viewMs, awayStartMs } = viewingSplit(state, entry, effectiveMs);
        const viewed = advanceSignal(
          {
            signal: state.signal,
            context: entry.context,
            elapsedMs: viewMs,
            demoMode: state.settings.demoMode,
          },
          config,
        );
        // The away part is settled with no tabs, so a gap past the engine's
        // 365-day cap is extended the same way the Settler extends it.
        const afterAway = settle(
          { ...state, signal: viewed, settledAtMs: awayStartMs, tabs: {} },
          effectiveMs,
        );

        const settled = settle(state, nowMs);
        expect(settled.settledAtMs).toBe(effectiveMs);
        expect(Math.abs(settled.signal - afterAway.signal)).toBeLessThanOrEqual(TOLERANCE);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 4: With no viewing tabs the signal never falls
  // (every Tab_Entry stale at settledAtMs, or none, with any clock reading)
  // Validates: Requirements 3.3, 4.3, 4.4
  it('Property 4: with every tab stale or no tabs the signal never falls', () => {
    fc.assert(
      fc.property(noViewingCaseArb, ({ state, nowMs }) => {
        // Guard: the generator left no Tab_Entry with a non-empty Viewing_Window.
        for (const entry of Object.values(state.tabs)) {
          expect(isStaleAt(entry, state.settledAtMs)).toBe(true);
        }

        const settled = settle(state, nowMs);
        expect(settled.signal).toBeGreaterThanOrEqual(state.signal);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 4: With no viewing tabs the signal never falls
  // (any tabs, with a clock reading that lets no time pass, so every window is empty)
  // Validates: Requirements 3.3, 4.3, 4.4
  it('Property 4: when no time passes the signal never falls, whatever the tabs', () => {
    fc.assert(
      fc.property(noTimeCaseArb, ({ state, nowMs }) => {
        // Guard: the Effective_Time is settledAtMs, so every Viewing_Window is empty.
        expect(effectiveTime(state, nowMs)).toBe(state.settledAtMs);

        const settled = settle(state, nowMs);
        expect(settled.signal).toBeGreaterThanOrEqual(state.signal);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 5: Adding a passive viewer never leaves more signal
  // (the state with one extra passive Tab_Entry settles to a signal no higher,
  // within the Tolerance, than the same state without it)
  // Validates: Requirements 4.1, 4.2, 4.5, 4.6
  it('Property 5: adding a passive viewer never leaves more signal', () => {
    fc.assert(
      fc.property(addedViewerCaseArb, ({ state, withViewer, nowMs }) => {
        // Guard for the exact-subtraction domain described above Property 5's arbitraries.
        fc.pre(splitPoints(withViewer).every(inExactRange));
        fc.pre(!Number.isFinite(nowMs) || inExactRange(nowMs));

        const settledWithout = settle(state, nowMs);
        const settledWith = settle(withViewer, nowMs);

        expect(settledWith.signal).toBeLessThanOrEqual(settledWithout.signal + TOLERANCE);
        // Adding a Tab_Entry is not a report, so the focus session ends the same way.
        expect(settledWith.focus).toEqual(settledWithout.focus);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 5: Adding a passive viewer never leaves more signal
  // (the result is independent of the order in which tabs are listed)
  // Validates: Requirements 4.1, 4.2, 4.5, 4.6
  it('Property 5: the settled state does not depend on the order of the tabs', () => {
    fc.assert(
      fc.property(reorderedCaseArb, ({ listed, reordered, nowMs }) => {
        const fromListed = settle(listed, nowMs);
        const fromReordered = settle(reordered, nowMs);

        expect(fromReordered.signal).toBe(fromListed.signal);
        expect(fromReordered).toEqual(fromListed);
      }),
      runs,
    );
  });
});
