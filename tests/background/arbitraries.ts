import * as fc from 'fast-check';
import type { Event, PartialSettingsMessage } from '../../src/background/events';
import type { Sender } from '../../src/background/messages';
import type { RateOverrides, StoredState } from '../../src/engine/state';
import {
  WEEK_MS,
  junkValueArb,
  signalArb,
  storedStateArb,
  validRateOverridesArb,
} from '../engine/arbitraries';

/** The few tab ids reports are generated for, so tabs are often reported more than once. */
export const TAB_IDS: readonly number[] = [0, 1, 2, 7];

export const tabIdArb: fc.Arbitrary<number> = fc.constantFrom(...TAB_IDS);

/** A Viewing report: visible, with intent passive or intentional. */
export const viewingReportArb: fc.Arbitrary<Event> = fc
  .record({
    tabId: tabIdArb,
    intent: fc.constantFrom(...(['passive', 'intentional'] as const)),
  })
  .map(({ tabId, intent }): Event => ({ kind: 'report', tabId, intent, visible: true }));

/** A hidden report, with any intent. */
export const hiddenReportArb: fc.Arbitrary<Event> = fc
  .record({
    tabId: tabIdArb,
    intent: fc.constantFrom(...(['passive', 'intentional', 'untracked'] as const)),
  })
  .map(({ tabId, intent }): Event => ({ kind: 'report', tabId, intent, visible: false }));

/** An untracked report, visible or hidden. */
export const untrackedReportArb: fc.Arbitrary<Event> = fc
  .record({ tabId: tabIdArb, visible: fc.boolean() })
  .map(({ tabId, visible }): Event => ({ kind: 'report', tabId, intent: 'untracked', visible }));

/** Any Page_Report Event, mostly Viewing reports. */
export const reportEventArb: fc.Arbitrary<Event> = fc.oneof(
  { arbitrary: viewingReportArb, weight: 3 },
  { arbitrary: hiddenReportArb, weight: 1 },
  { arbitrary: untrackedReportArb, weight: 1 },
);

/** Overrides whose createConfig fails validateConfig. */
const INVALID_OVERRIDES: readonly RateOverrides[] = [
  { passiveDrainPerMinute: 1.5 },
  { passiveDrainPerMinute: 2, intentionalDrainPerMinute: 2 },
  { demoMultiplier: 0 },
  { focusSessionMinutes: 0 },
  { focusBonus: 101 },
];

/** Overrides for an update-settings Event: empty (reset), valid or invalid. */
export const overridesChangeArb: fc.Arbitrary<RateOverrides> = fc.oneof(
  fc.constant<RateOverrides>({}),
  validRateOverridesArb,
  fc.constantFrom(...INVALID_OVERRIDES).map((overrides) => ({ ...overrides })),
);

type MutableSettingsChange = {
  -readonly [K in keyof PartialSettingsMessage]: PartialSettingsMessage[K];
};

/** A settings change holding one or more fields, with valid, empty or invalid overrides. */
export const settingsChangeArb: fc.Arbitrary<PartialSettingsMessage> = fc
  .record({
    demoMode: fc.option(fc.boolean(), { nil: undefined }),
    calmEffects: fc.option(fc.boolean(), { nil: undefined }),
    muteEffectsSound: fc.option(fc.boolean(), { nil: undefined }),
    rateOverrides: fc.option(overridesChangeArb, { nil: undefined }),
  })
  .map((fields): PartialSettingsMessage => {
    const change: MutableSettingsChange = {};
    if (fields.demoMode !== undefined) change.demoMode = fields.demoMode;
    if (fields.calmEffects !== undefined) change.calmEffects = fields.calmEffects;
    if (fields.muteEffectsSound !== undefined) change.muteEffectsSound = fields.muteEffectsSound;
    if (fields.rateOverrides !== undefined) change.rateOverrides = fields.rateOverrides;
    return change;
  })
  .filter((change) => Object.keys(change).length > 0);

const SIMPLE_EVENTS: readonly Event[] = [
  { kind: 'get-state' },
  { kind: 'start-focus' },
  { kind: 'cancel-focus' },
  { kind: 'tick' },
  { kind: 'focus-end' },
];

/** Any Event: reports for a few tab ids, every control event, tick and focus-end. */
export const eventArb: fc.Arbitrary<Event> = fc.oneof(
  { arbitrary: reportEventArb, weight: 4 },
  { arbitrary: fc.constantFrom(...SIMPLE_EVENTS), weight: 4 },
  {
    arbitrary: settingsChangeArb.map((settings): Event => ({ kind: 'update-settings', settings })),
    weight: 1,
  },
  { arbitrary: signalArb.map((signal): Event => ({ kind: 'set-signal', signal })), weight: 1 },
);

/** One Event with the clock reading it is handled at. */
export interface TimedEvent {
  readonly event: Event;
  readonly nowMs: number;
}

/**
 * The time between two events: none, around the heartbeat and stale-limit edges,
 * up to a few minutes, past a 25 minute session, or up to a week.
 */
export const clockStepMsArb: fc.Arbitrary<number> = fc.oneof(
  {
    arbitrary: fc.constantFrom(0, 1, 1000, 9_999, 10_000, 24_999, 25_000, 25_001, 60_000),
    weight: 3,
  },
  { arbitrary: fc.double({ min: 0, max: 120_000, noNaN: true }), weight: 3 },
  { arbitrary: fc.double({ min: 0, max: 2_000_000, noNaN: true }), weight: 2 },
  { arbitrary: fc.double({ min: 0, max: WEEK_MS, noNaN: true }), weight: 1 },
);

interface RawStep {
  readonly event: Event;
  readonly stepMs: number;
}

const rawStepsArb: fc.Arbitrary<readonly RawStep[]> = fc.array(
  fc.record({ event: eventArb, stepMs: clockStepMsArb }),
  { maxLength: 30 },
);

function toTimedEvents(startMs: number, steps: readonly RawStep[]): readonly TimedEvent[] {
  const timed: TimedEvent[] = [];
  let nowMs = startMs;
  for (const step of steps) {
    nowMs += step.stepMs;
    timed.push({ event: step.event, nowMs: nowMs === 0 ? 0 : nowMs });
  }
  return timed;
}

/** Ordered events whose clock readings start at startMs (plus a step) and never decrease. */
export function eventStepsArb(startMs: number): fc.Arbitrary<readonly TimedEvent[]> {
  return rawStepsArb.map((steps) => toTimedEvents(startMs, steps));
}

/** A valid Stored_State and the events handled after it. */
export interface EventSequence {
  readonly state: StoredState;
  readonly steps: readonly TimedEvent[];
}

/**
 * A valid Stored_State and an ordered list of events (reports, control events,
 * tick and focus-end) with non-decreasing clock readings. The readings usually
 * start at the state's settledAtMs, and sometimes up to a week before it, so the
 * first events can meet a backward clock.
 */
export const eventSequenceArb: fc.Arbitrary<EventSequence> = fc
  .record({
    state: storedStateArb,
    backMs: fc.oneof(
      { arbitrary: fc.constant(0), weight: 3 },
      { arbitrary: fc.double({ min: 0, max: WEEK_MS, noNaN: true }), weight: 1 },
    ),
    steps: rawStepsArb,
  })
  .map(({ state, backMs, steps }) => ({
    state,
    steps: toTimedEvents(state.settledAtMs - backMs, steps),
  }));

/** The extension id message tests validate against. */
export const TEST_EXTENSION_ID = 'test-extension-id';

const INTENTS = ['passive', 'intentional', 'untracked'] as const;

/** Every message type the validator accepts. */
const MESSAGE_TYPES: readonly unknown[] = [
  'report',
  'get-state',
  'start-focus',
  'cancel-focus',
  'update-settings',
  'set-signal',
];

/** A well-formed Page_Report message. */
export const reportMessageArb: fc.Arbitrary<unknown> = fc
  .record({ intent: fc.constantFrom(...INTENTS), visible: fc.boolean() })
  .map(({ intent, visible }) => ({ type: 'report', intent, visible }));

/** A well-formed Control_Message, including update-settings with invalid overrides. */
export const controlMessageArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constantFrom('get-state', 'start-focus', 'cancel-focus').map((type) => ({ type })),
  settingsChangeArb.map((settings) => ({ type: 'update-settings', settings })),
  signalArb.map((signal) => ({ type: 'set-signal', signal })),
);

/** A well-formed message of any type. */
export const wellFormedMessageArb: fc.Arbitrary<unknown> = fc.oneof(
  reportMessageArb,
  controlMessageArb,
);

/** A well-formed message with one field its type does not define. */
export const extraFieldMessageArb: fc.Arbitrary<unknown> = fc
  .record({
    message: wellFormedMessageArb,
    key: fc.oneof(
      fc.constantFrom('extra', 'tabId', 'intent', 'visible', 'settings', 'signal', '__proto__'),
      fc.string(),
    ),
    value: fc.anything(),
  })
  .filter(({ message, key }) => !Object.keys(message as object).includes(key))
  .map(({ message, key, value }) => ({ ...(message as object), [key]: value }));

/** Settings values update-settings must reject. */
const badSettingsArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constant({}),
  fc.constant({ demoMode: 'true' }),
  fc.constant({ calmEffects: 1 }),
  fc.constant({ muteEffectsSound: null }),
  fc.constant({ rateOverrides: { speed: 1 } }),
  fc.constant({ rateOverrides: { focusBonus: '40' } }),
  fc.constant({ rateOverrides: { focusBonus: Number.NaN } }),
  fc.constant({ rateOverrides: { demoMultiplier: Number.POSITIVE_INFINITY } }),
  fc.constant({ rateOverrides: [] }),
  fc.constant({ demoMode: true, colour: 'red' }),
  fc.constant([]),
  junkValueArb,
);

/** Messages the validator must reject whatever the sender. */
export const junkMessageArb: fc.Arbitrary<unknown> = fc.oneof(
  junkValueArb,
  fc.anything(),
  fc.constantFrom<unknown>(null, undefined, 0, 42, '', 'report', true),
  fc.array(wellFormedMessageArb, { minLength: 1, maxLength: 2 }),
  fc
    .constantFrom('tick', 'focus-end', 'Report', 'get_state', '', 'toString', '__proto__')
    .map((type) => ({ type })),
  fc
    .anything()
    .filter((type) => !MESSAGE_TYPES.includes(type))
    .map((type) => ({ type })),
  fc
    .record({ intent: fc.anything(), visible: fc.anything() })
    .filter(
      ({ intent, visible }) =>
        typeof visible !== 'boolean' || !(INTENTS as readonly unknown[]).includes(intent),
    )
    .map(({ intent, visible }) => ({ type: 'report', intent, visible })),
  badSettingsArb.map((settings) => ({ type: 'update-settings', settings })),
  fc
    .oneof(
      fc.constantFrom(
        -0.001,
        100.001,
        101,
        -1,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ),
      fc.double().filter((signal) => !(signal >= 0 && signal <= 100)),
      fc.string(),
      fc.constant(null),
    )
    .map((signal) => ({ type: 'set-signal', signal })),
);

/** Any message: well-formed, with an extra field, or junk. */
export const messageArb: fc.Arbitrary<unknown> = fc.oneof(
  { arbitrary: wellFormedMessageArb, weight: 3 },
  { arbitrary: extraFieldMessageArb, weight: 1 },
  { arbitrary: junkMessageArb, weight: 2 },
);

/**
 * A sender as Chrome may hand it over, with a `documentLifecycle` of any type.
 * Sender declares the field as a string; the validator must cope with anything.
 */
type RawSender = Omit<Sender, 'documentLifecycle'> & { readonly documentLifecycle?: unknown };

/** Stands for a sender that has no `documentLifecycle` field at all. Never reaches a sender. */
const NO_LIFECYCLE: unique symbol = Symbol('no documentLifecycle field');

/** The Document_Lifecycle values that count as `active`: missing, undefined and `active`. */
const ACTIVE_LIFECYCLES: readonly unknown[] = [NO_LIFECYCLE, undefined, 'active'];

/** The Document_Lifecycle values of a Departing_Document. */
const DEPARTING_LIFECYCLES = ['pending_deletion', 'cached'] as const;

/** Every Document_Lifecycle string Chrome defines. */
const KNOWN_LIFECYCLES: readonly unknown[] = ['prerender', 'active', 'cached', 'pending_deletion'];

/** A content-script sender in a tab, with the given frame and Document_Lifecycle. Plain data. */
function contentSender(tabId: number, frameId: number, lifecycle: unknown): Sender {
  const sender: RawSender =
    lifecycle === NO_LIFECYCLE
      ? { id: TEST_EXTENSION_ID, tab: { id: tabId }, frameId }
      : { id: TEST_EXTENSION_ID, tab: { id: tabId }, frameId, documentLifecycle: lifecycle };
  return sender as Sender;
}

/** Any frame id that is a safe integer of 0 or more, with 0 and small ids over-represented. */
const anyFrameIdArb: fc.Arbitrary<number> = fc.oneof(
  fc.constant(0),
  fc.integer({ min: 1, max: 100 }),
  fc.maxSafeNat(),
);

/** A frame id that is a safe integer above 0. */
const nonZeroFrameIdArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 1, max: 100 }),
  fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }),
);

/** Tab or frame ids that are not safe integers of 0 or more. */
const BAD_IDS: readonly number[] = [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53];

/** A `documentLifecycle` string that is none of the four Chrome defines. */
const unknownLifecycleArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constantFrom('', 'Active', 'PENDING_DELETION', 'pending-deletion', 'bfcache', ' active'),
  fc.string().filter((value) => !KNOWN_LIFECYCLES.includes(value)),
);

/** A `documentLifecycle` value that is present but not a string (undefined counts as missing). */
const nonStringLifecycleArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constantFrom<unknown>(null, 0, 1, true, false, Number.NaN),
  fc.anything().filter((value) => typeof value !== 'string' && value !== undefined),
);

/**
 * A content script in the top frame of a tab whose Document_Lifecycle is
 * missing, undefined or `active`: the only sender a Viewing report is accepted
 * from with `visible` kept.
 */
export const tabSenderArb: fc.Arbitrary<Sender> = fc
  .record({ tabId: tabIdArb, lifecycle: fc.constantFrom(...ACTIVE_LIFECYCLES) })
  .map(({ tabId, lifecycle }) => contentSender(tabId, 0, lifecycle));

/**
 * A Departing_Document: a content script in a tab whose Document_Lifecycle is
 * `pending_deletion` or `cached`, with any frame id. Its report is accepted with
 * `visible` forced to false.
 */
export const departingSenderArb: fc.Arbitrary<Sender> = fc
  .record({
    tabId: fc.oneof({ arbitrary: tabIdArb, weight: 3 }, { arbitrary: fc.maxSafeNat(), weight: 1 }),
    frameId: anyFrameIdArb,
    lifecycle: fc.constantFrom(...DEPARTING_LIFECYCLES),
  })
  .map(({ tabId, frameId, lifecycle }) => contentSender(tabId, frameId, lifecycle));

/** One of the extension's own pages: the only sender a Control_Message is accepted from. */
export const pageSenderArb: fc.Arbitrary<Sender> = fc.constantFrom<Sender>(
  { id: TEST_EXTENSION_ID },
  { id: TEST_EXTENSION_ID, tab: undefined },
);

/**
 * Report senders with a tab that the validator must reject for their frame or
 * Document_Lifecycle: a non-top frame that is active (or has no lifecycle), a
 * `prerender` document in any frame, an unknown lifecycle string, a lifecycle
 * that is not a string, and a Departing_Document whose tab or frame id is not
 * a safe integer of 0 or more.
 */
const wrongLifecycleSenderArb: fc.Arbitrary<Sender> = fc.oneof(
  fc
    .record({
      tabId: tabIdArb,
      frameId: nonZeroFrameIdArb,
      lifecycle: fc.constantFrom(...ACTIVE_LIFECYCLES),
    })
    .map(({ tabId, frameId, lifecycle }) => contentSender(tabId, frameId, lifecycle)),
  fc
    .record({ tabId: tabIdArb, frameId: anyFrameIdArb })
    .map(({ tabId, frameId }) => contentSender(tabId, frameId, 'prerender')),
  fc
    .record({
      tabId: tabIdArb,
      frameId: anyFrameIdArb,
      lifecycle: fc.oneof(unknownLifecycleArb, nonStringLifecycleArb),
    })
    .map(({ tabId, frameId, lifecycle }) => contentSender(tabId, frameId, lifecycle)),
  fc
    .record({
      tabId: fc.constantFrom(...BAD_IDS),
      frameId: anyFrameIdArb,
      lifecycle: fc.constantFrom(...DEPARTING_LIFECYCLES),
    })
    .map(({ tabId, frameId, lifecycle }) => contentSender(tabId, frameId, lifecycle)),
  fc
    .record({
      tabId: tabIdArb,
      frameId: fc.constantFrom(...BAD_IDS),
      lifecycle: fc.constantFrom(...DEPARTING_LIFECYCLES),
    })
    .map(({ tabId, frameId, lifecycle }) => contentSender(tabId, frameId, lifecycle)),
);

/**
 * Senders that are well-formed objects but allowed to send neither kind of
 * message. Each has a tab or lacks the extension id, so none is an extension page.
 */
export const wrongSenderArb: fc.Arbitrary<Sender> = fc.oneof(
  fc.integer({ min: 1, max: 100 }).map((frameId): Sender => ({ tab: { id: 3 }, frameId })),
  fc
    .constantFrom(...BAD_IDS)
    .map((id): Sender => ({ id: TEST_EXTENSION_ID, tab: { id }, frameId: 0 })),
  fc.constantFrom<Sender>(
    {},
    { frameId: 0 },
    { id: 'another-extension-id' },
    { id: '' },
    { id: 'another-extension-id', tab: { id: 3 }, frameId: 1 },
    { id: TEST_EXTENSION_ID, tab: {}, frameId: 1 },
  ),
  { arbitrary: wrongLifecycleSenderArb, weight: 3 },
);

/** Any value at all as a sender. */
const senderValueArb: fc.Arbitrary<unknown> = fc.oneof(junkValueArb, fc.anything());

/** Sender values of any shape, typed as Sender only because Chrome's type says so. */
export const junkSenderArb: fc.Arbitrary<Sender> = senderValueArb.map((value) => value as Sender);

/** Any sender: allowed tabs and pages, departing documents, wrong senders and junk. */
export const senderArb: fc.Arbitrary<Sender> = fc.oneof(
  { arbitrary: tabSenderArb, weight: 2 },
  { arbitrary: pageSenderArb, weight: 2 },
  { arbitrary: departingSenderArb, weight: 1 },
  { arbitrary: wrongSenderArb, weight: 1 },
  { arbitrary: junkSenderArb, weight: 1 },
);

/** A well-formed message with the sender it is accepted from. */
export interface AcceptedMessage {
  readonly message: unknown;
  readonly sender: Sender;
}

/**
 * A well-formed message paired with a sender the validator accepts it from:
 * a report from an active top frame or (less often) a Departing_Document, or
 * a Control_Message from an extension page.
 */
export const acceptedMessageArb: fc.Arbitrary<AcceptedMessage> = fc.oneof(
  { arbitrary: fc.record({ message: reportMessageArb, sender: tabSenderArb }), weight: 3 },
  { arbitrary: fc.record({ message: reportMessageArb, sender: departingSenderArb }), weight: 1 },
  { arbitrary: fc.record({ message: controlMessageArb, sender: pageSenderArb }), weight: 3 },
);
