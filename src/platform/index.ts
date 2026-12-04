import { FakeAction, chromeAction } from './action';
import type { Action } from './action';
import { FakeAlarms, chromeAlarms } from './alarms';
import type { Alarms } from './alarms';
import { FAKE_EXTENSION_ID, FakeRuntime, chromeRuntime } from './runtime';
import type { Runtime } from './runtime';
import { FakeStorage, chromeStorageLocal } from './storage';
import type { StorageArea } from './storage';
import { FakeWindows, chromeWindows } from './windows';
import type { Windows } from './windows';

export { FakeAction, chromeAction } from './action';
export type { Action } from './action';
export { FakeAlarms, chromeAlarms } from './alarms';
export type { AlarmInfo, Alarms } from './alarms';
export { FAKE_EXTENSION_ID, FakeRuntime, chromeRuntime } from './runtime';
export type { MessageListener, MessageResponder, Runtime, Sender } from './runtime';
export { FakeStorage, chromeStorageLocal } from './storage';
export type { StorageArea, StorageChange, StorageChangeListener } from './storage';
export { FakeWindows, chromeWindows } from './windows';
export type { PopupWindowInfo, WindowFacts, Windows } from './windows';

/** A source of the current time, in milliseconds since the epoch. */
export interface Clock {
  now(): number;
}

/** Every adapter the background and content logic use, passed in as one argument. */
export interface Platform {
  readonly storage: StorageArea;
  readonly alarms: Alarms;
  readonly runtime: Runtime;
  readonly clock: Clock;
  /**
   * `chrome.windows`, used only by the service worker for the Phone_Window_Request
   * (device-frame Requirement 13). Optional, so a platform built by hand for a content
   * script or the popup needs none; without it the worker moves no tab.
   */
  readonly windows?: Windows;
  /**
   * `chrome.action`, used only by the service worker to show the signal on the toolbar
   * icon. Optional for the same reason as `windows`; without it no badge is drawn.
   */
  readonly action?: Action;
}

/** A `Platform` made of Fakes, with their test controls visible. */
export interface FakePlatform extends Platform {
  readonly storage: FakeStorage;
  readonly alarms: FakeAlarms;
  readonly runtime: FakeRuntime;
  readonly clock: FakeClock;
  readonly windows: FakeWindows;
  readonly action: FakeAction;
}

/**
 * Builds the real clock.
 *
 * Invariants: `now()` returns `Date.now()` at the moment of each call and
 * nothing else; no reading is cached.
 */
export function systemClock(): Clock {
  return { now: () => Date.now() };
}

/**
 * A clock for tests whose time changes only when a test sets or advances it.
 *
 * Invariants: `now()` returns exactly the last time given to the constructor,
 * `set` or `advance`, with no rounding or validation, so tests can also feed
 * NaN, infinities or backward jumps.
 */
export class FakeClock implements Clock {
  /** Creates a clock reading `nowMs` (0 when omitted). */
  constructor(private nowMs = 0) {}

  /** The current fake time. */
  now(): number {
    return this.nowMs;
  }

  /** Sets the fake time to `nowMs`, which may be earlier than the current time. */
  set(nowMs: number): void {
    this.nowMs = nowMs;
  }

  /** Moves the fake time by `deltaMs`, which may be negative. */
  advance(deltaMs: number): void {
    this.nowMs += deltaMs;
  }
}

/**
 * Builds the real `Platform` over `chrome.storage.local`, `chrome.alarms`,
 * `chrome.runtime`, `chrome.windows`, `chrome.action` and `Date.now`.
 *
 * Invariants: no `chrome` API is touched by this call or by importing this
 * module; each adapter reaches Chrome only when one of its members is used;
 * call it only in an extension context.
 */
export function chromePlatform(): Platform {
  return {
    storage: chromeStorageLocal(),
    alarms: chromeAlarms(),
    runtime: chromeRuntime(),
    clock: systemClock(),
    windows: chromeWindows(),
    action: chromeAction(),
  };
}

/** Options for `fakePlatform`. */
export interface FakePlatformOptions {
  /** The runtime's extension id. Defaults to `FAKE_EXTENSION_ID`. */
  readonly id?: string;
  /** The clock's starting time. Defaults to 0. */
  readonly nowMs?: number;
}

/**
 * Builds a `Platform` of fresh, empty Fakes for tests.
 *
 * Invariants: every call returns new, independent Fakes (empty storage, no
 * alarms, no windows, no badge, no listeners, nothing sent); uses no Chrome API, DOM or
 * real clock, so it runs in plain Node.
 */
export function fakePlatform(options: FakePlatformOptions = {}): FakePlatform {
  return {
    storage: new FakeStorage(),
    alarms: new FakeAlarms(),
    runtime: new FakeRuntime(options.id ?? FAKE_EXTENSION_ID),
    clock: new FakeClock(options.nowMs ?? 0),
    windows: new FakeWindows(),
    action: new FakeAction(),
  };
}
