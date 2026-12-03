import type { EngineConfig, RateOverrides } from '../engine';
import type { Intent } from '../intent';
import { siteForHost } from '../intent/hosts';
import type { Event, PartialSettingsMessage } from './events';
import type { PhoneWindowRequest } from './phone-window';

/**
 * Who sent a message, as far as the validator needs to know. Declared here,
 * structurally, so this module imports nothing from `src/platform/`; Chrome's
 * `MessageSender` and the platform `Sender` both fit it.
 */
export interface Sender {
  readonly id?: string;
  readonly tab?: { readonly id?: number; readonly windowId?: number };
  readonly frameId?: number;
  /** The Document_Lifecycle; absent or undefined counts as `active`. */
  readonly documentLifecycle?: string;
  /** The sender frame's URL; read only for the Phone_Window_Request. */
  readonly url?: string;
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

const SETTINGS_FLAGS = ['demoMode', 'calmEffects', 'muteEffectsSound', 'phoneWindow'] as const;

/** The Document_Lifecycle values Chrome puts on a sender. */
const DOCUMENT_LIFECYCLES = ['prerender', 'active', 'cached', 'pending_deletion'] as const;

type DocumentLifecycle = (typeof DOCUMENT_LIFECYCLES)[number];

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

function isDocumentLifecycle(value: unknown): value is DocumentLifecycle {
  return typeof value === 'string' && (DOCUMENT_LIFECYCLES as readonly string[]).includes(value);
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

/** True for a safe integer of 0 or more. */
function isIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Where a report came from, once its sender is accepted. */
interface ReportSource {
  readonly tabId: number;
  /** True for a Departing_Document, whose report always counts as not viewing. */
  readonly departing: boolean;
}

/**
 * The sender's Document_Lifecycle: `active` when absent or undefined, the
 * string when it is one of the four known ones, otherwise null (an accessor,
 * a non-string or an unknown string). Never runs a getter.
 */
function documentLifecycle(sender: unknown): DocumentLifecycle | null {
  const lifecycle = ownValue(sender, 'documentLifecycle');
  if (lifecycle === undefined) {
    return 'active';
  }
  return isDocumentLifecycle(lifecycle) ? lifecycle : null;
}

/**
 * The report's source when the sender is a tab (safe integer id of 0 or more,
 * safe integer `frameId` of 0 or more) and either its active top document
 * (`frameId` 0, lifecycle `active`) or a Departing_Document (lifecycle
 * `pending_deletion` or `cached`, any `frameId`); otherwise null.
 */
function reportSource(sender: unknown): ReportSource | null {
  const tabId = ownValue(ownValue(sender, 'tab'), 'id');
  const frameId = ownValue(sender, 'frameId');
  if (!isIndex(tabId) || !isIndex(frameId)) {
    return null;
  }
  const lifecycle = documentLifecycle(sender);
  if (lifecycle === 'pending_deletion' || lifecycle === 'cached') {
    return { tabId: noNegativeZero(tabId), departing: true };
  }
  if (lifecycle === 'active' && frameId === 0) {
    return { tabId: noNegativeZero(tabId), departing: false };
  }
  return null;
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

/**
 * The Event for a well-formed report from an accepted tab sender, otherwise
 * null. A Departing_Document's report always gets `visible` false.
 */
function validateReport(fields: Fields, sender: unknown): Event | null {
  if (!hasExactly(fields, ['type', 'intent', 'visible'])) {
    return null;
  }
  const intent = fields.get('intent');
  const visible = fields.get('visible');
  if (!isIntent(intent) || typeof visible !== 'boolean') {
    return null;
  }
  const source = reportSource(sender);
  if (source === null) {
    return null;
  }
  return { kind: 'report', tabId: source.tabId, intent, visible: visible && !source.departing };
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
 *   `visible`, and a sender whose `tab.id` and `frameId` are safe integers of 0
 *   or more; the sender's Document_Lifecycle (`documentLifecycle`, read as an
 *   own data field without running a getter; absent or undefined counts as
 *   `active`) must be `active` with `frameId` 0, or `pending_deletion` or
 *   `cached` (a Departing_Document) with any `frameId`; `prerender`, an
 *   `active` sender with a non-zero `frameId`, an accessor, a non-string and
 *   any other string are rejected;
 * - an accepted report gives `{ kind: 'report', tabId, intent, visible }`, with
 *   `visible` false for a Departing_Document whatever the message said, so such
 *   a report can only remove its tab's entry, never add or refresh one;
 * - a Control_Message is accepted only when `sender.id` equals a non-empty
 *   `extensionId` and `sender.tab` is absent or undefined;
 * - `update-settings` needs `settings` to be a plain object with one or more of
 *   `demoMode`, `calmEffects`, `muteEffectsSound`, `phoneWindow` (booleans) and `rateOverrides`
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

/** The Phone_Window_Request's `type`. */
export const PHONE_WINDOW_MESSAGE_TYPE = 'phone-window';

/** True when the value is a URL whose host is an Instagram or X host in TRACKED_HOSTS. */
function isPhoneSiteUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  let host: string;
  try {
    host = new URL(value).hostname;
  } catch {
    return false;
  }
  const site = siteForHost(host);
  return site === 'instagram' || site === 'x';
}

function validatePhoneWindow(message: unknown, sender: unknown): PhoneWindowRequest | null {
  const fields = plainFields(message);
  if (fields === null || fields.get('type') !== PHONE_WINDOW_MESSAGE_TYPE) return null;
  if (!hasExactly(fields, ['type', 'availHeight'])) return null;
  const availHeight = fields.get('availHeight');
  if (!isFiniteNumber(availHeight)) return null;
  if (typeof sender !== 'object' || sender === null) return null;
  const tab = ownValue(sender, 'tab');
  const tabId = ownValue(tab, 'id');
  const windowId = ownValue(tab, 'windowId');
  if (!isIndex(tabId) || !isIndex(windowId) || ownValue(sender, 'frameId') !== 0) return null;
  if (documentLifecycle(sender) !== 'active') return null;
  if (!isPhoneSiteUrl(ownValue(sender, 'url'))) return null;
  return {
    tabId: noNegativeZero(tabId),
    windowId: noNegativeZero(windowId),
    availHeight: noNegativeZero(availHeight),
  };
}

/**
 * Turns an incoming Phone_Window_Request and its sender into a request the worker can
 * act on, or rejects it with null (device-frame Requirement 13.3).
 *
 * Invariants:
 * - pure and total: never throws for any message or sender, including throwing getters,
 *   accessors and hostile or revoked proxies; runs no getter on the message or the
 *   sender (fields are read as own data descriptors); uses no Chrome API, DOM, storage,
 *   timer or clock; never mutates its inputs;
 * - the message must be a plain object with exactly `type` `phone-window` and a finite
 *   number `availHeight`;
 * - the sender must be a tab's active top document: `frameId` exactly 0, a
 *   Document_Lifecycle that is missing, undefined or `active`, a `tab.id` and a
 *   `tab.windowId` that are safe integers of 0 or more, and a `url` whose host
 *   `siteForHost` maps to `instagram` or `x`; so an extension page (no tab), a
 *   sub-frame, a departing, cached or prerendered document, and any other site are
 *   rejected;
 * - an accepted request is a fresh `{ tabId, windowId, availHeight }` with `-0` as `0`;
 * - `validateMessage` knows nothing of this type and rejects it.
 */
export function validatePhoneWindowRequest(
  message: unknown,
  sender: Sender,
): PhoneWindowRequest | null {
  try {
    return validatePhoneWindow(message, sender);
  } catch {
    return null;
  }
}
