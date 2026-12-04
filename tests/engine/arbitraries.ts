import * as fc from 'fast-check';
import {
  DEFAULT_CONFIG,
  createConfig,
  validateConfig,
  type EngineConfig,
} from '../../src/engine/config';
import type { FocusSession } from '../../src/engine/focus';
import type { ViewingContext } from '../../src/engine/sanitise';
import type {
  FocusAbandonedBy,
  RateOverrides,
  Settings,
  StoredState,
  TabEntry,
} from '../../src/engine/state';
import { localDayKey, type DayRecord } from '../../src/engine/week';

/** Number of runs for every property test. */
export const PROPERTY_RUNS = 200;

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const CONTEXTS: readonly ViewingContext[] = ['passive', 'intentional', 'away'];

/** A finite signal in 0..100, with the stage boundaries over-represented. */
export const signalArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 100, noNaN: true }),
  fc.constantFrom(0, 0.001, 19.999, 20, 40, 60, 80, 99.999, 100),
);

/** Any number a corrupted store could hand back, including NaN and infinities. */
export const anySignalArb: fc.Arbitrary<number> = fc.oneof(
  signalArb,
  fc.double(),
  fc.constantFrom(NaN, Infinity, -Infinity, -1, 101),
);

/** A finite, non-negative elapsed time: zero, tiny, minutes, a week, and huge values. */
export const elapsedMsArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1e-9, 1, 1000, 60_000, WEEK_MS, Number.MAX_SAFE_INTEGER),
  fc.double({ min: 0, max: 1e-3, noNaN: true }),
  fc.double({ min: 0, max: 3_600_000, noNaN: true }),
  fc.double({ min: 0, max: WEEK_MS, noNaN: true }),
  fc.integer({ min: 0, max: WEEK_MS }),
  fc.double({ min: 0, max: Number.MAX_SAFE_INTEGER, noNaN: true }),
);

/** Elapsed time including negative, NaN and infinite values. */
export const anyElapsedMsArb: fc.Arbitrary<number> = fc.oneof(
  elapsedMsArb,
  fc.double(),
  fc.constantFrom(NaN, Infinity, -Infinity, -1),
);

export const contextArb: fc.Arbitrary<ViewingContext> = fc.constantFrom(...CONTEXTS);

/** A viewing context (direction-fixed) that drains. */
export const viewingContextArb: fc.Arbitrary<ViewingContext> = fc.constantFrom(
  ...(['passive', 'intentional'] as const),
);

/** Any string, with the known contexts and near misses over-represented. */
export const anyContextStringArb: fc.Arbitrary<string> = fc.oneof(
  contextArb,
  fc.string(),
  fc.constantFrom('', 'PASSIVE', 'Away', 'untracked'),
);

function numberIn(min: number, max: number, edges: readonly number[]): fc.Arbitrary<number> {
  return fc.oneof(fc.double({ min, max, noNaN: true }), fc.constantFrom(...edges));
}

/** A configuration that passes validateConfig, with passive strictly above intentional. */
export const validConfigArb: fc.Arbitrary<EngineConfig> = fc
  .record({
    intentional: numberIn(0, 20, [0, 1.5]),
    gap: numberIn(0.001, 20, [0.001, 2.5]),
    awayRefillPerMinute: numberIn(0, 20, [0, 1]),
    focusBonus: numberIn(0, 100, [0, 40, 100]),
    focusSessionMinutes: numberIn(0.01, 240, [0.01, 25]),
    demoMultiplier: numberIn(1, 10_000, [1, 60, 10_000]),
  })
  .map(({ intentional, gap, ...rest }) => ({
    ...rest,
    intentionalDrainPerMinute: intentional,
    passiveDrainPerMinute: intentional + gap,
  }));

function anyConfigNumber(): fc.Arbitrary<number> {
  return fc.oneof(
    fc.double(),
    fc.double({ min: -10, max: 150, noNaN: true }),
    fc.constantFrom(0, 1, 100, 101, 10_000, 10_001, -1, NaN, Infinity, -Infinity),
  );
}

/** A configuration that may be valid or invalid in any field. */
export const anyConfigArb: fc.Arbitrary<EngineConfig> = fc.record({
  passiveDrainPerMinute: anyConfigNumber(),
  intentionalDrainPerMinute: anyConfigNumber(),
  awayRefillPerMinute: anyConfigNumber(),
  focusBonus: anyConfigNumber(),
  focusSessionMinutes: anyConfigNumber(),
  demoMultiplier: anyConfigNumber(),
});

/** Replaces -0 with 0, as repairState does, so generated states survive JSON unchanged. */
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG) as (keyof EngineConfig)[];

/** A finite time in milliseconds: realistic clock readings and wide doubles. Never -0. */
export const timeMsArb: fc.Arbitrary<number> = fc
  .oneof(
    fc.double({ min: 1_600_000_000_000, max: 2_000_000_000_000, noNaN: true }).map(Math.round),
    fc.constantFrom(0, 1, 1_700_000_000_000),
    fc.double({ min: -1e13, max: 1e13, noNaN: true }),
  )
  .map(noNegativeZero);

interface TabSeed {
  readonly id: number;
  readonly context: TabEntry['context'];
  readonly ageMs: number;
}

/** How long before settledAtMs a tab last reported, with the stale-limit edges included. */
const tabAgeMsArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1, 9_999, 10_000, 24_999, 25_000, 25_001),
  fc.double({ min: 0, max: 60_000, noNaN: true }),
  fc.double({ min: 0, max: WEEK_MS, noNaN: true }),
);

const tabSeedArb: fc.Arbitrary<TabSeed> = fc.record({
  id: fc.oneof(fc.nat({ max: 40 }), fc.nat()),
  context: fc.constantFrom(...(['passive', 'intentional'] as const)),
  ageMs: tabAgeMsArb,
});

/** No tabs, a few tabs, or many tabs, each with a distinct id. */
const tabSeedsArb: fc.Arbitrary<readonly TabSeed[]> = fc.oneof(
  fc.constant<readonly TabSeed[]>([]),
  fc.uniqueArray(tabSeedArb, { selector: (seed) => seed.id, minLength: 1, maxLength: 3 }),
  fc.uniqueArray(tabSeedArb, { selector: (seed) => seed.id, minLength: 4, maxLength: 30 }),
);

interface FocusSeed {
  readonly status: FocusSession['status'];
  readonly startOffsetMs: number;
  readonly lengthMs: number;
}

/** No session, or a running, completed or abandoned one starting near settledAtMs. */
const focusSeedArb: fc.Arbitrary<FocusSeed | null> = fc.oneof(
  fc.constant(null),
  fc.record({
    status: fc.constantFrom(...(['running', 'completed', 'abandoned'] as const)),
    startOffsetMs: fc.oneof(
      fc.constantFrom(0, 25_000, 1_500_000),
      fc.double({ min: -3_600_000, max: 3_600_000, noNaN: true }),
    ),
    lengthMs: fc.oneof(
      fc.constantFrom(25_000, 1_500_000),
      fc.double({ min: 1, max: 7_200_000, noNaN: true }),
    ),
  }),
);

function focusFromSeed(seed: FocusSeed | null, settledAtMs: number): FocusSession | null {
  if (seed === null) {
    return null;
  }
  return {
    status: seed.status,
    startedAtMs: noNegativeZero(settledAtMs - seed.startOffsetMs),
    lengthMs: seed.lengthMs,
  };
}

function toOverrides(partial: Partial<EngineConfig>): RateOverrides {
  const overrides: { [field: string]: number } = {};
  for (const [key, value] of Object.entries(partial)) {
    if (typeof value === 'number') {
      overrides[key] = noNegativeZero(value);
    }
  }
  return overrides;
}

/** Non-empty overrides (some or all fields of a valid config) that pass validateConfig. */
export const validRateOverridesArb: fc.Arbitrary<RateOverrides> = fc
  .record({ config: validConfigArb, keys: fc.subarray(CONFIG_KEYS, { minLength: 1 }) })
  .map(({ config, keys }) => {
    const partial: { -readonly [K in keyof EngineConfig]?: number } = {};
    for (const key of keys) {
      partial[key] = config[key];
    }
    return partial;
  })
  .filter((partial) => validateConfig(createConfig(partial)).ok)
  .map(toOverrides);

/** Valid settings: every flag combination, with empty or valid overrides. */
export const settingsArb: fc.Arbitrary<Settings> = fc
  .record({
    demoMode: fc.boolean(),
    calmEffects: fc.boolean(),
    muteEffectsSound: fc.boolean(),
    phoneWindow: fc.boolean(),
    rateOverrides: fc.oneof(fc.constant<RateOverrides>({}), validRateOverridesArb),
  })
  .map((settings) => ({ ...settings, rateOverrides: { ...settings.rateOverrides } }));

interface WeekSeed {
  readonly offset: number;
  readonly passiveMs: number;
  readonly intentionalMs: number;
  readonly zeroCount: number;
  readonly focusCount: number;
}

/** Up to seven days, each 0 to 6 days before the state's own day, with real viewing time. */
const weekSeedsArb: fc.Arbitrary<readonly WeekSeed[]> = fc.array(
  fc.record({
    offset: fc.integer({ min: 0, max: 6 }),
    passiveMs: fc.integer({ min: 0, max: 86_400_000 }),
    intentionalMs: fc.integer({ min: 0, max: 86_400_000 }),
    zeroCount: fc.nat({ max: 20 }),
    focusCount: fc.nat({ max: 20 }),
  }),
  { maxLength: 7 },
);

/**
 * A valid weekly record built from seeds: distinct local days within the week ending on the
 * day of `settledAtMs`, in date order, with seconds kept as whole milliseconds. Plain data,
 * never -0, so it survives a JSON round trip and `settle` keeps every day.
 */
function weekFromSeeds(seeds: readonly WeekSeed[], settledAtMs: number): readonly DayRecord[] {
  const base = new Date(Math.min(Math.max(settledAtMs, 0), 253_402_214_400_000));
  const byDay = new Map<string, DayRecord>();
  for (const seed of seeds) {
    const noon = new Date(
      base.getFullYear(),
      base.getMonth(),
      base.getDate() - seed.offset,
      12,
    ).getTime();
    if (noon < 0) continue;
    const day = localDayKey(noon);
    if (byDay.has(day)) continue;
    byDay.set(day, {
      day,
      passiveSeconds: seed.passiveMs / 1000,
      intentionalSeconds: seed.intentionalMs / 1000,
      zeroCount: seed.zeroCount,
      focusCount: seed.focusCount,
    });
  }
  return [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

/**
 * A valid Stored_State (Requirement 1): empty and many-tab maps with every
 * lastReportMs at or before settledAtMs, running, completed, abandoned or null
 * focus, demo mode on and off, and empty or valid overrides. focusAbandonedBy is
 * cancel, tracked-site or null beside an abandoned session and null otherwise.
 * Plain objects only, never -0, so it survives structuredClone and a JSON round
 * trip unchanged.
 */
export const storedStateArb: fc.Arbitrary<StoredState> = fc
  .record({
    signal: signalArb,
    settledAtMs: timeMsArb,
    tabSeeds: tabSeedsArb,
    focusSeed: focusSeedArb,
    abandonedBy: fc.constantFrom<FocusAbandonedBy>('cancel', 'tracked-site', null),
    settings: settingsArb,
    week: weekSeedsArb,
  })
  .map(({ signal, settledAtMs, tabSeeds, focusSeed, abandonedBy, settings, week: weekSeeds }): StoredState => {
    const tabs: { [tabId: string]: TabEntry } = {};
    for (const seed of tabSeeds) {
      tabs[String(seed.id)] = {
        context: seed.context,
        lastReportMs: noNegativeZero(settledAtMs - seed.ageMs),
      };
    }
    const focus = focusFromSeed(focusSeed, settledAtMs);
    const focusAbandonedBy = focus !== null && focus.status === 'abandoned' ? abandonedBy : null;
    return {
      version: 1,
      signal: noNegativeZero(signal),
      settledAtMs,
      tabs,
      focus,
      focusAbandonedBy,
      settings,
      week: weekFromSeeds(weekSeeds, settledAtMs),
    };
  });

const badNumberArb: fc.Arbitrary<number> = fc.constantFrom(
  NaN,
  Infinity,
  -Infinity,
  -0,
  -1,
  101,
  150,
  1e308,
  -1e308,
);

/** Values of the wrong type for most fields, plus out-of-range and non-finite numbers. */
const WRONG_TYPE_VALUES: readonly unknown[] = [undefined, null, true, false, '', 'abc', '42'];

const wrongTypeArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constantFrom(...WRONG_TYPE_VALUES),
  badNumberArb,
  fc.double(),
  fc.string(),
  fc.array(fc.integer(), { maxLength: 3 }),
  fc.constant(null).map(() => ({})),
);

const STATE_FIELDS = [
  'version',
  'signal',
  'settledAtMs',
  'tabs',
  'focus',
  'focusAbandonedBy',
  'settings',
  'week',
] as const;
const SETTINGS_FLAGS = ['demoMode', 'calmEffects', 'muteEffectsSound'] as const;
const BAD_TAB_KEYS = [
  '-1',
  '1.5',
  'abc',
  '01',
  '007',
  '',
  ' 7',
  '7 ',
  '1e3',
  'NaN',
  'Infinity',
  '9007199254740993',
  '__proto__',
  'constructor',
] as const;

const BAD_CONTEXTS: readonly unknown[] = ['away', 'untracked', 'PASSIVE', '', 1, null];
const ANY_STATUSES: readonly unknown[] = [
  'running',
  'completed',
  'abandoned',
  'paused',
  'RUNNING',
  '',
  3,
];
const BAD_OVERRIDES: readonly unknown[] = [
  { loudness: 3 },
  { passiveDrainPerMinute: 1.5 },
  { passiveDrainPerMinute: 2, intentionalDrainPerMinute: 2 },
  { demoMultiplier: 0 },
];

const badTabEntryArb: fc.Arbitrary<unknown> = fc.oneof(
  wrongTypeArb,
  fc.record({
    context: fc.constantFrom(...BAD_CONTEXTS),
    lastReportMs: fc.double(),
  }),
  fc.record({
    context: fc.constantFrom('passive', 'intentional'),
    lastReportMs: fc.oneof(badNumberArb, wrongTypeArb),
  }),
);

const badFocusArb: fc.Arbitrary<unknown> = fc.oneof(
  wrongTypeArb,
  fc.record({
    status: fc.constantFrom(...ANY_STATUSES),
    startedAtMs: fc.oneof(timeMsArb, badNumberArb, wrongTypeArb),
    lengthMs: fc.oneof(fc.constantFrom(0, -0, -1, 1_500_000), badNumberArb, wrongTypeArb),
  }),
);

const badOverridesArb: fc.Arbitrary<unknown> = fc.oneof(
  wrongTypeArb,
  fc.constantFrom(...BAD_OVERRIDES),
  fc
    .record({ field: fc.constantFrom(...CONFIG_KEYS), value: wrongTypeArb })
    .map(({ field, value }) => ({ [field]: value })),
  validRateOverridesArb.map((overrides) => ({ ...overrides, extraField: 1 })),
);

/**
 * Any value repairState may meet: non-objects, arbitrary values, valid states
 * with one field replaced by a wrong type or a bad number, extra fields and a
 * different version, bad tab keys, bad and future Tab_Entries, bad focus
 * sessions, non-boolean flags and invalid overrides.
 */
export const junkValueArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.anything(),
  wrongTypeArb,
  fc
    .record({
      state: storedStateArb,
      field: fc.constantFrom(...STATE_FIELDS),
      junk: wrongTypeArb,
    })
    .map(({ state, field, junk }) => ({ ...state, [field]: junk })),
  fc
    .record({
      state: storedStateArb,
      field: fc.constantFrom('signal', 'settledAtMs'),
      junk: badNumberArb,
    })
    .map(({ state, field, junk }) => ({ ...state, [field]: junk })),
  fc
    .record({ state: storedStateArb, extra: fc.string(), junk: fc.anything() })
    .map(({ state, extra, junk }) => ({ ...state, version: 2, [extra]: junk })),
  fc
    .record({ state: storedStateArb, key: fc.constantFrom(...BAD_TAB_KEYS) })
    .map(({ state, key }) => ({
      ...state,
      tabs: { ...state.tabs, [key]: { context: 'passive', lastReportMs: state.settledAtMs } },
    })),
  fc
    .record({ state: storedStateArb, id: fc.nat(), entry: badTabEntryArb })
    .map(({ state, id, entry }) => ({ ...state, tabs: { ...state.tabs, [String(id)]: entry } })),
  fc
    .record({
      state: storedStateArb,
      id: fc.nat(),
      aheadMs: fc.double({ min: 1, max: WEEK_MS, noNaN: true }),
    })
    .map(({ state, id, aheadMs }) => ({
      ...state,
      tabs: {
        ...state.tabs,
        [String(id)]: { context: 'intentional', lastReportMs: state.settledAtMs + aheadMs },
      },
    })),
  fc
    .record({ state: storedStateArb, focus: badFocusArb })
    .map(({ state, focus }) => ({ ...state, focus })),
  fc
    .record({
      state: storedStateArb,
      flag: fc.constantFrom(...SETTINGS_FLAGS),
      junk: wrongTypeArb,
    })
    .map(({ state, flag, junk }) => ({
      ...state,
      settings: { ...state.settings, [flag]: junk },
    })),
  fc
    .record({ state: storedStateArb, overrides: badOverridesArb })
    .map(({ state, overrides }) => ({
      ...state,
      settings: { ...state.settings, rateOverrides: overrides },
    })),
);

/**
 * Any clock reading: realistic and wide finite values (so against a state from
 * storedStateArb it is often a backward jump), NaN and both infinities.
 */
export const clockArb: fc.Arbitrary<number> = fc.oneof(
  timeMsArb,
  fc.double(),
  fc.constantFrom(NaN, Infinity, -Infinity, 0, -1, Number.MAX_VALUE, -Number.MAX_VALUE),
);

/**
 * A clock reading relative to a base time: unchanged, a little or a lot later,
 * a backward jump of up to a week, or not finite.
 */
export function clockNearArb(baseMs: number): fc.Arbitrary<number> {
  return fc.oneof(
    fc.constant(baseMs),
    fc.double({ min: 0, max: 120_000, noNaN: true }).map((deltaMs) => baseMs + deltaMs),
    fc.double({ min: 0, max: 2 * WEEK_MS, noNaN: true }).map((deltaMs) => baseMs + deltaMs),
    fc.double({ min: 0, max: WEEK_MS, noNaN: true }).map((deltaMs) => baseMs - deltaMs),
    fc.constantFrom(NaN, Infinity, -Infinity),
  );
}
