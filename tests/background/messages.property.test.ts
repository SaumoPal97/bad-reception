import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Event, PartialSettingsMessage } from '../../src/background/events';
import { validateMessage, type Sender } from '../../src/background/messages';
import {
  DEFAULT_CONFIG,
  createConfig,
  validateConfig,
  type EngineConfig,
} from '../../src/engine/config';
import { repairState, type RateOverrides, type StoredState } from '../../src/engine/state';
import { PROPERTY_RUNS, clockArb, junkValueArb, storedStateArb } from '../engine/arbitraries';
import {
  TEST_EXTENSION_ID,
  controlMessageArb,
  departingSenderArb,
  extraFieldMessageArb,
  junkMessageArb,
  messageArb,
  pageSenderArb,
  reportMessageArb,
  senderArb,
  tabSenderArb,
  wellFormedMessageArb,
  wrongSenderArb,
} from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG) as readonly (keyof EngineConfig)[];
const STATE_KEYS = [
  'focus',
  'focusAbandonedBy',
  'settings',
  'settledAtMs',
  'signal',
  'tabs',
  'version',
  'week',
];
const SETTINGS_KEYS = [
  'calmEffects',
  'demoMode',
  'muteEffectsSound',
  'phoneWindow',
  'rateOverrides',
];
const TAB_KEYS = ['context', 'lastReportMs'];
const FOCUS_KEYS = ['lengthMs', 'startedAtMs', 'status'];
const TAB_ID = /^(0|[1-9][0-9]*)$/;
const INTENTS: readonly string[] = ['passive', 'intentional', 'untracked'];
const SETTINGS_FLAGS = ['demoMode', 'calmEffects', 'muteEffectsSound', 'phoneWindow'] as const;
const SETTINGS_MESSAGE_KEYS: readonly string[] = [...SETTINGS_FLAGS, 'rateOverrides'];

/** The exact sorted field list of each Event kind. */
const EVENT_KEYS: { readonly [K in Event['kind']]: readonly string[] } = {
  report: ['intent', 'kind', 'tabId', 'visible'],
  'get-state': ['kind'],
  'start-focus': ['kind'],
  'cancel-focus': ['kind'],
  'update-settings': ['kind', 'settings'],
  'set-signal': ['kind', 'signal'],
  tick: ['kind'],
  'focus-end': ['kind'],
};

// ---------------------------------------------------------------------------
// Hostile values: throwing getters, throwing, revoked and transparent proxies,
// symbol keys, non-enumerable fields and foreign prototypes.
//
// Rule: a hostile object must be built inside the property predicate, never
// returned from an arbitrary. fast-check probes every generated value (it runs
// `fc.cloneMethod in value` when wrapping it, and fc.stringify when reporting a
// counterexample), which would hit a hostile object's traps and getters before
// the code under test runs. Arbitraries yield plain recipes; the predicate calls
// hostileState, applyRecipe or buildSender to turn a recipe into the hostile value.
// ---------------------------------------------------------------------------

type HostileMode =
  | 'getter'
  | 'throwing-proxy'
  | 'revoked-proxy'
  | 'transparent-proxy'
  | 'symbol-key'
  | 'hidden-field'
  | 'foreign-prototype';

const HOSTILE_MODES: readonly HostileMode[] = [
  'getter',
  'throwing-proxy',
  'revoked-proxy',
  'transparent-proxy',
  'symbol-key',
  'hidden-field',
  'foreign-prototype',
];

function boom(): never {
  throw new Error('hostile trap');
}

/** A proxy handler whose every trap throws. */
const THROWING_HANDLER: ProxyHandler<object> = {
  get: boom,
  set: boom,
  has: boom,
  ownKeys: boom,
  getOwnPropertyDescriptor: boom,
  defineProperty: boom,
  deleteProperty: boom,
  getPrototypeOf: boom,
  setPrototypeOf: boom,
  isExtensible: boom,
  preventExtensions: boom,
};

/** Defines an ordinary enumerable data field, even for a key such as `__proto__`. */
function defineField(target: object, key: string, value: unknown): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

/** A new plain object with the same own enumerable string-keyed fields. */
function copyFields(base: object): object {
  const copy: object = {};
  for (const [key, value] of Object.entries(base)) {
    defineField(copy, key, value);
  }
  return copy;
}

/** A copy of the object with one field set or replaced. */
function withField(base: object, key: string, value: unknown): object {
  const copy = copyFields(base);
  defineField(copy, key, value);
  return copy;
}

/** One own data field of an object, or undefined. Never runs a getter. */
function ownField(base: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(base, key);
  if (descriptor === undefined || !('value' in descriptor)) {
    return undefined;
  }
  return descriptor.value as unknown;
}

/** One of the object's own keys, chosen by index, or the fallback when it has none. */
function pickKey(base: object, index: number, fallback: string): string {
  const keys = Object.keys(base);
  return keys[index % keys.length] ?? fallback;
}

/**
 * A hostile version of a plain object. The `getter` mode turns one field into an
 * enumerable accessor that calls onGet and throws.
 */
function makeHostile(
  base: object,
  mode: HostileMode,
  keyIndex: number,
  onGet: () => void,
): unknown {
  const copy = copyFields(base);
  const key = pickKey(base, keyIndex, 'hostile');
  switch (mode) {
    case 'getter':
      Object.defineProperty(copy, key, {
        enumerable: true,
        configurable: true,
        get(): never {
          onGet();
          throw new Error('hostile getter');
        },
      });
      return copy;
    case 'throwing-proxy':
      return new Proxy(copy, THROWING_HANDLER);
    case 'revoked-proxy': {
      const { proxy, revoke } = Proxy.revocable(copy, {});
      revoke();
      return proxy;
    }
    case 'transparent-proxy':
      return new Proxy(copy, {});
    case 'symbol-key':
      Object.defineProperty(copy, Symbol('hostile'), { value: 1, enumerable: true });
      return copy;
    case 'hidden-field':
      Object.defineProperty(copy, key, { value: ownField(base, key), enumerable: false });
      return copy;
    case 'foreign-prototype':
      Object.setPrototypeOf(copy, { inherited: true });
      return copy;
  }
}

function noop(): void {
  // Getters on stored state may run: repairState is allowed to read fields.
}

type StateTarget = 'top' | 'settings' | 'rateOverrides' | 'tabs' | 'tab-entry' | 'focus';

const STATE_TARGETS: readonly StateTarget[] = [
  'top',
  'settings',
  'rateOverrides',
  'tabs',
  'tab-entry',
  'focus',
];

interface StateRecipe {
  readonly state: StoredState;
  readonly target: StateTarget;
  readonly mode: HostileMode;
  readonly keyIndex: number;
}

const stateRecipeArb: fc.Arbitrary<StateRecipe> = fc.record({
  state: storedStateArb,
  target: fc.constantFrom(...STATE_TARGETS),
  mode: fc.constantFrom(...HOSTILE_MODES),
  keyIndex: fc.nat(),
});

/** A valid Stored_State with the whole state, or one part of it, made hostile. */
function hostileState({ state, target, mode, keyIndex }: StateRecipe): unknown {
  const hostile = (base: object): unknown => makeHostile(base, mode, keyIndex, noop);
  switch (target) {
    case 'top':
      return hostile(state);
    case 'settings':
      return withField(state, 'settings', hostile(state.settings));
    case 'rateOverrides': {
      const overrides = hostile(state.settings.rateOverrides);
      return withField(state, 'settings', withField(state.settings, 'rateOverrides', overrides));
    }
    case 'tabs':
      return withField(state, 'tabs', hostile(state.tabs));
    case 'tab-entry': {
      const tabId = pickKey(state.tabs, keyIndex, '0');
      const entry = state.tabs[tabId] ?? { context: 'passive', lastReportMs: state.settledAtMs };
      return withField(state, 'tabs', withField(state.tabs, tabId, hostile(entry)));
    }
    case 'focus': {
      const focus = state.focus ?? {
        status: 'running',
        startedAtMs: state.settledAtMs,
        lengthMs: 1_500_000,
      };
      return withField(state, 'focus', hostile(focus));
    }
  }
}

interface HostileRecipe {
  readonly base: object;
  readonly mode: HostileMode;
  readonly keyIndex: number;
  /** Make the nested `settings` (messages) or `tab` (senders) hostile instead, when present. */
  readonly nested: boolean;
}

function hostileRecipeArb(baseArb: fc.Arbitrary<object>): fc.Arbitrary<HostileRecipe> {
  return fc.record({
    base: baseArb,
    mode: fc.constantFrom(...HOSTILE_MODES),
    keyIndex: fc.nat(),
    nested: fc.boolean(),
  });
}

/** The recipe applied to the base itself, or to its nested object field when asked. */
function applyRecipe(recipe: HostileRecipe, nestedKey: string, onGet: () => void): unknown {
  const { base, mode, keyIndex, nested } = recipe;
  const inner = nested ? ownField(base, nestedKey) : undefined;
  if (typeof inner === 'object' && inner !== null) {
    return withField(base, nestedKey, makeHostile(inner, mode, keyIndex, onGet));
  }
  return makeHostile(base, mode, keyIndex, onGet);
}

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

const wellFormedObjectArb: fc.Arbitrary<object> = wellFormedMessageArb.filter(isObject);

const hostileMessageRecipeArb = hostileRecipeArb(wellFormedObjectArb);

const senderRecipeArb = hostileRecipeArb(fc.oneof(tabSenderArb, departingSenderArb, pageSenderArb));

/** A plain description of a sender: an ordinary one, or a recipe for a hostile one. */
type SenderSpec =
  | { readonly kind: 'plain'; readonly sender: Sender }
  | { readonly kind: 'hostile'; readonly recipe: HostileRecipe };

/** Specs for any sender, including hostile ones. Every generated value is plain data. */
const senderSpecArb: fc.Arbitrary<SenderSpec> = fc.oneof(
  {
    arbitrary: senderArb.map((sender): SenderSpec => ({ kind: 'plain', sender })),
    weight: 3,
  },
  {
    arbitrary: senderRecipeArb.map((recipe): SenderSpec => ({ kind: 'hostile', recipe })),
    weight: 1,
  },
);

/**
 * The sender a spec describes. A hostile spec gives an allowed sender (a top-frame
 * tab, a Departing_Document or an extension page) made hostile at the top level or
 * in its `tab`. Call only inside a property predicate.
 */
function buildSender(spec: SenderSpec): Sender {
  if (spec.kind === 'plain') {
    return spec.sender;
  }
  return applyRecipe(spec.recipe, 'tab', noop) as Sender;
}

/** Mostly the real extension id, sometimes empty, another id or any value at all. */
const extensionIdArb: fc.Arbitrary<string> = fc.oneof(
  { arbitrary: fc.constant(TEST_EXTENSION_ID), weight: 4 },
  { arbitrary: fc.constantFrom('', 'another-extension-id'), weight: 1 },
  { arbitrary: fc.anything().map((value) => value as string), weight: 1 },
);

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

function isPlainObject(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function sortedKeys(value: object): string[] {
  return Object.keys(value).sort();
}

function overridesPassValidation(overrides: RateOverrides): boolean {
  const partial: { -readonly [K in keyof EngineConfig]?: number } = {};
  for (const key of CONFIG_KEYS) {
    const value = overrides[key];
    if (value !== undefined) {
      partial[key] = value;
    }
  }
  return validateConfig(createConfig(partial)).ok;
}

/** Asserts every criterion of Requirement 1 (shape, ranges, plain data) for one state. */
function expectValidStoredState(state: StoredState): void {
  expect(isPlainObject(state)).toBe(true);
  expect(sortedKeys(state)).toEqual(STATE_KEYS);
  expect(state.version).toBe(1);

  expect(Number.isFinite(state.signal)).toBe(true);
  expect(state.signal).toBeGreaterThanOrEqual(0);
  expect(state.signal).toBeLessThanOrEqual(100);
  expect(Object.is(state.signal, -0)).toBe(false);
  expect(Number.isFinite(state.settledAtMs)).toBe(true);
  expect(Object.is(state.settledAtMs, -0)).toBe(false);

  expect(isPlainObject(state.tabs)).toBe(true);
  for (const [tabId, entry] of Object.entries(state.tabs)) {
    expect(TAB_ID.test(tabId) && Number.isSafeInteger(Number(tabId))).toBe(true);
    expect(isPlainObject(entry)).toBe(true);
    expect(sortedKeys(entry)).toEqual(TAB_KEYS);
    expect(['passive', 'intentional']).toContain(entry.context);
    expect(Number.isFinite(entry.lastReportMs)).toBe(true);
    expect(entry.lastReportMs).toBeLessThanOrEqual(state.settledAtMs);
  }

  if (state.focus !== null) {
    expect(isPlainObject(state.focus)).toBe(true);
    expect(sortedKeys(state.focus)).toEqual(FOCUS_KEYS);
    expect(['running', 'completed', 'abandoned']).toContain(state.focus.status);
    expect(Number.isFinite(state.focus.startedAtMs)).toBe(true);
    expect(Number.isFinite(state.focus.lengthMs)).toBe(true);
    expect(state.focus.lengthMs).toBeGreaterThan(0);
  }

  const { settings } = state;
  expect(isPlainObject(settings)).toBe(true);
  expect(sortedKeys(settings)).toEqual(SETTINGS_KEYS);
  expect(typeof settings.demoMode).toBe('boolean');
  expect(typeof settings.calmEffects).toBe('boolean');
  expect(typeof settings.muteEffectsSound).toBe('boolean');
  expect(typeof settings.phoneWindow).toBe('boolean');
  expect(isPlainObject(settings.rateOverrides)).toBe(true);
  for (const [field, value] of Object.entries(settings.rateOverrides)) {
    expect((CONFIG_KEYS as readonly string[]).includes(field)).toBe(true);
    expect(Number.isFinite(value)).toBe(true);
  }
  expect(overridesPassValidation(settings.rateOverrides)).toBe(true);

  const cloned: unknown = structuredClone(state);
  const parsed: unknown = JSON.parse(JSON.stringify(state));
  expect(cloned).toEqual(state);
  expect(parsed).toEqual(state);
}

/** Asserts the repaired state is valid and that repairing it again changes nothing. */
function expectRepairedAndStable(value: unknown, nowMs: number, laterMs: number): void {
  const repaired = repairState(value, nowMs);
  expectValidStoredState(repaired);
  const again = repairState(repaired, laterMs);
  expect(again).toEqual(repaired);
  expect(again).not.toBe(repaired);
}

function expectWellFormedSettings(settings: PartialSettingsMessage): void {
  expect(isPlainObject(settings)).toBe(true);
  const keys = Object.keys(settings);
  expect(keys.length).toBeGreaterThan(0);
  for (const key of keys) {
    expect(SETTINGS_MESSAGE_KEYS).toContain(key);
  }
  for (const flag of SETTINGS_FLAGS) {
    if (Object.hasOwn(settings, flag)) {
      expect(typeof settings[flag]).toBe('boolean');
    }
  }
  if (Object.hasOwn(settings, 'rateOverrides')) {
    const overrides: RateOverrides = settings.rateOverrides ?? {};
    expect(isPlainObject(settings.rateOverrides)).toBe(true);
    for (const [field, value] of Object.entries(overrides)) {
      expect((CONFIG_KEYS as readonly string[]).includes(field)).toBe(true);
      expect(Number.isFinite(value)).toBe(true);
    }
  }
}

/** Asserts the validator's result is null or a well-formed Event a message can produce. */
function expectNullOrWellFormedEvent(event: Event | null): void {
  if (event === null) {
    return;
  }
  expect(isPlainObject(event)).toBe(true);
  expect(['tick', 'focus-end']).not.toContain(event.kind);
  expect(sortedKeys(event)).toEqual(EVENT_KEYS[event.kind]);
  switch (event.kind) {
    case 'report':
      expect(Number.isSafeInteger(event.tabId)).toBe(true);
      expect(event.tabId).toBeGreaterThanOrEqual(0);
      expect(Object.is(event.tabId, -0)).toBe(false);
      expect(INTENTS).toContain(event.intent);
      expect(typeof event.visible).toBe('boolean');
      break;
    case 'update-settings':
      expectWellFormedSettings(event.settings);
      break;
    case 'set-signal':
      expect(Number.isFinite(event.signal)).toBe(true);
      expect(event.signal).toBeGreaterThanOrEqual(0);
      expect(event.signal).toBeLessThanOrEqual(100);
      expect(Object.is(event.signal, -0)).toBe(false);
      break;
    default:
      break;
  }
  const parsed: unknown = JSON.parse(JSON.stringify(event));
  expect(parsed).toEqual(event);
}

/** A structured clone of the value, or null when it cannot be cloned. */
function snapshot(value: unknown): { readonly value: unknown } | null {
  try {
    return { value: structuredClone(value) };
  } catch {
    return null;
  }
}

interface MessageAndSender {
  readonly message: unknown;
  readonly sender: Sender;
}

/** A well-formed message paired with a sender that may not send it. */
const wrongSenderMessageArb: fc.Arbitrary<MessageAndSender> = fc.oneof(
  fc.record({ message: reportMessageArb, sender: fc.oneof(pageSenderArb, wrongSenderArb) }),
  fc.record({
    message: controlMessageArb,
    sender: fc.oneof(tabSenderArb, departingSenderArb, wrongSenderArb),
  }),
);

const REPORT_INTENTS = ['passive', 'intentional', 'untracked'] as const;

/** The fields of a well-formed Page_Report message. */
interface ReportFields {
  readonly intent: (typeof REPORT_INTENTS)[number];
  readonly visible: boolean;
}

const reportFieldsArb: fc.Arbitrary<ReportFields> = fc.record({
  intent: fc.constantFrom(...REPORT_INTENTS),
  visible: fc.boolean(),
});

/** The fields of a Viewing report: visible, with intent passive or intentional. */
const viewingFieldsArb: fc.Arbitrary<ReportFields> = fc.record({
  intent: fc.constantFrom(...(['passive', 'intentional'] as const)),
  visible: fc.constant(true),
});

function reportMessage({ intent, visible }: ReportFields): unknown {
  return { type: 'report', intent, visible };
}

/**
 * True when a plain sender is the active top document of a tab: `frameId` 0 and
 * a `documentLifecycle` that is missing, undefined or `active`.
 */
function isActiveTopSender(sender: unknown): boolean {
  if (!isObject(sender)) {
    return false;
  }
  const lifecycle = ownField(sender, 'documentLifecycle');
  return ownField(sender, 'frameId') === 0 && (lifecycle === undefined || lifecycle === 'active');
}

/** Top-frame and departing senders that carry an own `documentLifecycle` field. */
const lifecycleSenderArb: fc.Arbitrary<object> = fc
  .oneof(tabSenderArb, departingSenderArb)
  .filter((sender) => Object.hasOwn(sender, 'documentLifecycle'));

describe('Property 8: repair and validation never throw', () => {
  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('repairState returns a valid, repair-stable Stored_State for any value and clock', () => {
    fc.assert(
      fc.property(junkValueArb, clockArb, clockArb, (value, nowMs, laterMs) => {
        expectRepairedAndStable(value, nowMs, laterMs);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('repairState survives throwing getters, proxies and foreign prototypes', () => {
    fc.assert(
      fc.property(stateRecipeArb, clockArb, clockArb, (recipe, nowMs, laterMs) => {
        expectRepairedAndStable(hostileState(recipe), nowMs, laterMs);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('repairState returns an equal new object for an already-valid Stored_State', () => {
    fc.assert(
      fc.property(storedStateArb, clockArb, (state, nowMs) => {
        const repaired = repairState(state, nowMs);
        expect(repaired).toEqual(state);
        expect(repaired).not.toBe(state);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('validateMessage returns null or a well-formed Event, never mutating the message', () => {
    fc.assert(
      fc.property(messageArb, senderSpecArb, extensionIdArb, (message, spec, extensionId) => {
        const sender = buildSender(spec);
        const before = snapshot(message);
        expectNullOrWellFormedEvent(validateMessage(message, sender, extensionId));
        if (before !== null) {
          expect(message).toEqual(before.value);
        }
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('validateMessage rejects hostile messages without running their getters', () => {
    fc.assert(
      fc.property(
        hostileMessageRecipeArb,
        senderSpecArb,
        extensionIdArb,
        (recipe, senderSpec, extensionId) => {
          const sender = buildSender(senderSpec);
          let getterCalls = 0;
          const message = applyRecipe(recipe, 'settings', () => {
            getterCalls += 1;
          });
          const event = validateMessage(message, sender, extensionId);
          expectNullOrWellFormedEvent(event);
          expect(getterCalls).toBe(0);
          if (recipe.mode !== 'transparent-proxy') {
            expect(event).toBeNull();
          }
        },
      ),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('validateMessage rejects extra-field and junk messages from any sender', () => {
    fc.assert(
      fc.property(
        fc.oneof(extraFieldMessageArb, junkMessageArb),
        senderSpecArb,
        extensionIdArb,
        (message, senderSpec, extensionId) => {
          expect(validateMessage(message, buildSender(senderSpec), extensionId)).toBeNull();
        },
      ),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('validateMessage rejects a well-formed message from a sender that may not send it', () => {
    fc.assert(
      fc.property(wrongSenderMessageArb, ({ message, sender }) => {
        expect(validateMessage(message, sender, TEST_EXTENSION_ID)).toBeNull();
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('validateMessage accepts a report from a Departing_Document only as not viewing', () => {
    fc.assert(
      fc.property(reportFieldsArb, departingSenderArb, (fields, sender) => {
        const event = validateMessage(reportMessage(fields), sender, TEST_EXTENSION_ID);
        expect(sender.tab?.id).toBeDefined();
        expect(event).toStrictEqual({
          kind: 'report',
          tabId: sender.tab?.id,
          intent: fields.intent,
          visible: false,
        });
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('validateMessage keeps a Viewing report visible from an active top-frame sender', () => {
    fc.assert(
      fc.property(viewingFieldsArb, tabSenderArb, (fields, sender) => {
        const event = validateMessage(reportMessage(fields), sender, TEST_EXTENSION_ID);
        expect(event).toStrictEqual({
          kind: 'report',
          tabId: sender.tab?.id,
          intent: fields.intent,
          visible: true,
        });
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('validateMessage gives a visible report only to an active top-frame sender', () => {
    fc.assert(
      fc.property(reportFieldsArb, senderArb, (fields, sender) => {
        const event = validateMessage(reportMessage(fields), sender, TEST_EXTENSION_ID);
        if (event !== null && event.kind === 'report' && event.visible) {
          expect(fields.visible).toBe(true);
          expect(isActiveTopSender(sender)).toBe(true);
        }
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 8: Repair and validation never throw
  // Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5
  it('validateMessage rejects a report whose sender documentLifecycle is an accessor', () => {
    fc.assert(
      fc.property(lifecycleSenderArb, reportFieldsArb, (base, fields) => {
        // The recipe targets the documentLifecycle key; the hostile sender is
        // built here, inside the predicate, never by an arbitrary. The getter
        // must not run: the validator reads the field's descriptor only.
        const recipe: HostileRecipe = {
          base,
          mode: 'getter',
          keyIndex: Object.keys(base).indexOf('documentLifecycle'),
          nested: false,
        };
        let getterCalls = 0;
        const sender = applyRecipe(recipe, 'tab', () => {
          getterCalls += 1;
        }) as Sender;
        expect(validateMessage(reportMessage(fields), sender, TEST_EXTENSION_ID)).toBeNull();
        expect(getterCalls).toBe(0);
      }),
      runs,
    );
  });
});
