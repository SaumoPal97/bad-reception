import type { EngineConfig, RateOverrides } from '../engine';
import type { Intent } from '../intent';
import type { Event, PartialSettingsMessage } from './events';

/**
 * Who sent a message, as far as the validator needs to know. Declared here,
 * structurally, so this module imports nothing from `src/platform/`; Chrome's
 * `MessageSender` and the platform `Sender` both fit it.
 */
export interface Sender {
  readonly id?: string;
  readonly tab?: { readonly id?: number };
  readonly frameId?: number;
}

/** A message's own fields, copied once so later checks never touch the original. */
type Fields = ReadonlyMap<string, unknown>;

/** Marks a sender field that is an accessor rather than a plain value. Equals nothing valid. */
const UNREADABLE: unique symbol = Symbol('unreadable');

/** Every EngineConfig field. The mapped type makes the compiler reject a missing or extra key. */
const CONFIG_FIELDS: { readonly [K in keyof EngineConfig]: true } = {
  passiveDrainPerMinute: true,
  intentionalDrainPerMinute: true,
  awayRefillPerMinute: true,
  focusBonus: true,
  focusSessionMinutes: true,
  demoMultiplier: true,
};

const SETTINGS_FLAGS = ['demoMode', 'calmEffects', 'muteEffectsSound'] as const;

type SettingsFlag = (typeof SETTINGS_FLAGS)[number];

type MutableSettings = {
  -readonly [K in keyof PartialSettingsMessage]: PartialSettingsMessage[K];
};

type SimpleControlType = 'get-state' | 'start-focus' | 'cancel-focus';

/** The Events for the Control_Messages that carry no fields beyond `type`. */
const SIMPLE_CONTROL_EVENTS: { readonly [K in SimpleControlType]: Event } = {
  'get-state': { kind: 'get-state' },
  'start-focus': { kind: 'start-focus' },
  'cancel-focus': { kind: 'cancel-focus' },
};

/** Replaces -0 with 0. */
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isIntent(value: unknown): value is Intent {
  return value === 'passive' || value === 'intentional' || value === 'untracked';
}

function isSettingsFlag(key: string): key is SettingsFlag {
  return (SETTINGS_FLAGS as readonly string[]).includes(key);
}

function isConfigField(key: string): boolean {
  return Object.hasOwn(CONFIG_FIELDS, key);
}

/**
 * The own fields of a plain object (prototype `Object.prototype` or `null`, not
 * an array), or null when the value is not one or has a symbol key, an
 * accessor or a non-enumerable field. Reads each descriptor once and never runs
 * a getter. May throw for a hostile proxy; the caller catches.
 */
function plainFields(value: unknown): Fields | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    return null;
  }
  const fields = new Map<string, unknown>();
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string') {
      return null;
    }
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !descriptor.enumerable || !('value' in descriptor)) {
      return null;
    }
    fields.set(key, descriptor.value);
  }
  return fields;
}

/** True when the fields are exactly the given keys, no more and no fewer. */
function hasExactly(fields: Fields, keys: readonly string[]): boolean {
  return fields.size === keys.length && keys.every((key) => fields.has(key));
}

/**
 * One own field of any object: its value, `undefined` when absent, or
 * UNREADABLE when it is an accessor. Never runs a getter.
 */
function ownValue(target: unknown, key: string): unknown {
  if (typeof target !== 'object' || target === null) {
    return undefined;
  }
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  if (descriptor === undefined) {
    return undefined;
  }
  return 'value' in descriptor ? descriptor.value : UNREADABLE;
}

/** The sender's tab id when it is a top-frame tab with a safe integer id of 0 or more. */
function reportTabId(sender: unknown): number | null {
  const tabId = ownValue(ownValue(sender, 'tab'), 'id');
  if (ownValue(sender, 'frameId') !== 0) {
    return null;
  }
  if (typeof tabId !== 'number' || !Number.isSafeInteger(tabId) || tabId < 0) {
    return null;
  }
  return noNegativeZero(tabId);
}

/** True when the sender is one of the extension's own pages: its id and no tab. */
function isExtensionPage(sender: unknown, extensionId: unknown): boolean {
  if (typeof sender !== 'object' || sender === null) {
    return false;
  }
  if (typeof extensionId !== 'string' || extensionId.length === 0) {
    return false;
  }
  return ownValue(sender, 'id') === extensionId && ownValue(sender, 'tab') === undefined;
}

/** A fresh copy of the overrides when every field is an EngineConfig field with a finite number. */
function parseOverrides(value: unknown): RateOverrides | null {
  const fields = plainFields(value);
  if (fields === null) {
    return null;
  }
  const overrides: { [field: string]: number } = {};
  for (const [key, field] of fields) {
    if (!isConfigField(key) || !isFiniteNumber(field)) {
      return null;
    }
    overrides[key] = noNegativeZero(field);
  }
  return overrides;
}

/** A fresh settings change holding one or more known settings with the right types. */
function parseSettings(value: unknown): PartialSettingsMessage | null {
  const fields = plainFields(value);
  if (fields === null || fields.size === 0) {
    return null;
  }
  const settings: MutableSettings = {};
  for (const [key, field] of fields) {
    if (isSettingsFlag(key)) {
      if (typeof field !== 'boolean') {
        return null;
      }
      settings[key] = field;
    } else if (key === 'rateOverrides') {
      const overrides = parseOverrides(field);
      if (overrides === null) {
        return null;
      }
      settings.rateOverrides = overrides;
    } else {
      return null;
    }
  }
  return settings;
}

/** The Event for a well-formed report from a top-frame tab, otherwise null. */
function validateReport(fields: Fields, sender: unknown): Event | null {
  if (!hasExactly(fields, ['type', 'intent', 'visible'])) {
    return null;
  }
  const intent = fields.get('intent');
  const visible = fields.get('visible');
  if (!isIntent(intent) || typeof visible !== 'boolean') {
    return null;
  }
  const tabId = reportTabId(sender);
  if (tabId === null) {
    return null;
  }
  return { kind: 'report', tabId, intent, visible };
}

/** The Event for a well-formed Control_Message, ignoring the sender, otherwise null. */
function controlEvent(type: unknown, fields: Fields): Event | null {
  if (type === 'get-state' || type === 'start-focus' || type === 'cancel-focus') {
    return hasExactly(fields, ['type']) ? { ...SIMPLE_CONTROL_EVENTS[type] } : null;
  }
  if (type === 'update-settings') {
    if (!hasExactly(fields, ['type', 'settings'])) {
      return null;
    }
    const settings = parseSettings(fields.get('settings'));
    return settings === null ? null : { kind: 'update-settings', settings };
  }
  if (type === 'set-signal') {
    if (!hasExactly(fields, ['type', 'signal'])) {
      return null;
    }
    const signal = fields.get('signal');
    if (!isFiniteNumber(signal) || signal < 0 || signal > 100) {
      return null;
    }
    return { kind: 'set-signal', signal: noNegativeZero(signal) };
  }
  return null;
}

function validate(message: unknown, sender: unknown, extensionId: unknown): Event | null {
  const fields = plainFields(message);
  if (fields === null) {
    return null;
  }
  const type = fields.get('type');
  if (type === 'report') {
    return validateReport(fields, sender);
  }
  const event = controlEvent(type, fields);
  if (event === null || !isExtensionPage(sender, extensionId)) {
    return null;
  }
  return event;
}

/**
 * Turns an incoming message and its sender into an Event, or rejects it with
 * null (the Message_Validator).
 *
 * Invariants:
 * - pure and total: never throws for any message, sender or extension id value,
 *   including throwing getters, accessors and hostile or revoked proxies (any
 *   failure while inspecting gives null); runs no getter on the message; uses
 *   no Chrome API, DOM, storage, timer or clock; never mutates its inputs;
 * - the message must be a plain object (prototype `Object.prototype` or `null`,
 *   not an array) with only enumerable string-keyed data fields, whose `type` is
 *   `report`, `get-state`, `start-focus`, `cancel-focus`, `update-settings` or
 *   `set-signal` and whose other fields are exactly the ones that type defines;
 * - `report` needs `intent` `passive`, `intentional` or `untracked` and a boolean
 *   `visible`, and is accepted only when `sender.frameId` is 0 and `sender.tab.id`
 *   is a safe integer of 0 or more; it gives `{ kind: 'report', tabId, intent, visible }`;
 * - a Control_Message is accepted only when `sender.id` equals a non-empty
 *   `extensionId` and `sender.tab` is absent or undefined;
 * - `update-settings` needs `settings` to be a plain object with one or more of
 *   `demoMode`, `calmEffects`, `muteEffectsSound` (booleans) and `rateOverrides`
 *   (a plain object, possibly empty, of EngineConfig fields with finite numbers)
 *   and nothing else; whether the overrides pass validateConfig is left to the
 *   Event_Reducer;
 * - `set-signal` needs `signal` to be a finite number from 0 to 100;
 * - an accepted Event is built from fresh plain objects holding copies of the
 *   values, never references to the message, and `-0` becomes `0`;
 * - `tick` and `focus-end` are never produced.
 */
export function validateMessage(
  message: unknown,
  sender: Sender,
  extensionId: string,
): Event | null {
  try {
    return validate(message, sender, extensionId);
  } catch {
    return null;
  }
}
