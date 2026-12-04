import { describe, expect, it } from 'vitest';
import {
  FOCUS_ALARM,
  STATE_KEY,
  TICK_ALARM,
  TICK_PERIOD_MINUTES,
  startWorker,
  type WorkerResponse,
} from '../../src/background/worker';
import { freshState, settle, type StoredState } from '../../src/engine';
import type { Intent } from '../../src/intent';
import { fakePlatform, type FakePlatform, type Sender } from '../../src/platform';

const T0 = 1_700_000_000_000;
const MINUTE = 60_000;
const SESSION_MS = 25 * MINUTE;

const REJECTED: WorkerResponse = { ok: false };
const GET_STATE = { type: 'get-state' };
const START_FOCUS = { type: 'start-focus' };
const CANCEL_FOCUS = { type: 'cancel-focus' };

/**
 * Resolves after every pending microtask has run. Every Fake resolves its
 * promises in microtasks and the worker uses no timers, so one macrotask turn
 * drains the whole queue. Used after events that have no response (install,
 * startup, alarms), so the test can check storage without adding a write of
 * its own, as a trailing `get-state` message would.
 */
function flush(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/** A Page_Report message. */
function report(intent: Intent, visible = true): unknown {
  return { type: 'report', intent, visible };
}

/** An `update-settings` message. */
function updateSettings(settings: Record<string, unknown>): unknown {
  return { type: 'update-settings', settings };
}

/** A sender for the extension's own pages (the popup): its id and no tab. */
function popup(platform: FakePlatform): Sender {
  return { id: platform.runtime.id };
}

/** A sender for a content script in frame `frameId` (default the top frame) of tab `tabId`. */
function tab(platform: FakePlatform, tabId: number, frameId = 0): Sender {
  return { id: platform.runtime.id, tab: { id: tabId }, frameId };
}

/** Delivers a message to the worker and resolves with its response. */
async function send(
  platform: FakePlatform,
  message: unknown,
  sender: Sender,
): Promise<WorkerResponse> {
  return (await platform.runtime.deliver(message, sender)) as WorkerResponse;
}

/** The state of an `{ ok: true }` response; fails the test for `{ ok: false }`. */
function okState(response: WorkerResponse): StoredState {
  if (!response.ok) {
    throw new Error('expected { ok: true }');
  }
  return response.state;
}

/** The stored state; fails the test when nothing is stored. */
async function stored(platform: FakePlatform): Promise<StoredState> {
  const value = await platform.storage.get(STATE_KEY);
  expect(value).toBeDefined();
  return value as StoredState;
}

/** Records every storage write from now on. */
function trackWrites(platform: FakePlatform): unknown[] {
  const writes: unknown[] = [];
  platform.storage.onChanged((area, changes) => {
    writes.push({ area, changes });
  });
  return writes;
}

/** A started worker over fresh Fakes, installed with the fresh state at T0. */
async function installed(): Promise<FakePlatform> {
  const platform = fakePlatform({ nowMs: T0 });
  startWorker(platform);
  platform.runtime.fireInstalled();
  await flush();
  return platform;
}

describe('startWorker', () => {
  it('registers every listener before it returns', async () => {
    const forMessage = fakePlatform({ nowMs: T0 });
    startWorker(forMessage);
    // Delivered before any await: undefined would mean no listener kept the channel open.
    const response = send(forMessage, GET_STATE, popup(forMessage));

    const forAlarm = fakePlatform({ nowMs: T0 });
    startWorker(forAlarm);
    forAlarm.alarms.fire(TICK_ALARM);

    const forInstall = fakePlatform({ nowMs: T0 });
    startWorker(forInstall);
    forInstall.runtime.fireInstalled();

    const forStartup = fakePlatform({ nowMs: T0 });
    startWorker(forStartup);
    forStartup.runtime.fireStartup();

    await expect(response).resolves.toEqual({ ok: true, state: freshState(T0) });
    await flush();
    expect(await stored(forAlarm)).toEqual(freshState(T0));
    expect(forInstall.alarms.names()).toContain(TICK_ALARM);
    expect(forStartup.alarms.names()).toContain(TICK_ALARM);
  });

  it('writes the fresh state and creates the tick alarm on install', async () => {
    const platform = await installed();

    expect(await stored(platform)).toEqual(freshState(T0));
    expect(platform.alarms.info(TICK_ALARM)).toEqual({ periodInMinutes: 0.5 });
    expect(TICK_PERIOD_MINUTES).toBe(0.5);
    expect(platform.alarms.names()).toEqual([TICK_ALARM]);
  });

  it('keeps the stored signal, tabs, focus and settings on startup', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    const state: StoredState = {
      version: 1,
      signal: 42,
      settledAtMs: T0,
      tabs: { '5': { context: 'intentional', lastReportMs: T0 } },
      focus: { status: 'running', startedAtMs: T0, lengthMs: SESSION_MS },
      focusAbandonedBy: null,
      settings: {
        demoMode: false,
        calmEffects: true,
        muteEffectsSound: true,
        phoneWindow: false,
        rateOverrides: { passiveDrainPerMinute: 5 },
      },
      week: [],
    };
    // An unknown field is dropped by the repair; everything else is kept.
    await platform.storage.set(STATE_KEY, { ...state, extra: 'dropped' });
    // An existing tick alarm is left as it is.
    await platform.alarms.create(TICK_ALARM, { periodInMinutes: 1 });

    startWorker(platform);
    platform.runtime.fireStartup();
    await flush();

    expect(await stored(platform)).toEqual(state);
    expect(platform.alarms.info(TICK_ALARM)).toEqual({ periodInMinutes: 1 });
    expect(platform.alarms.info(FOCUS_ALARM)).toEqual({ when: T0 + SESSION_MS });
  });

  it('handles messages one at a time so no write is lost', async () => {
    const platform = await installed();

    const first = send(platform, report('passive'), tab(platform, 3));
    const second = send(platform, report('intentional'), tab(platform, 4));
    await Promise.all([first, second]);

    expect((await stored(platform)).tabs).toEqual({
      '3': { context: 'passive', lastReportMs: T0 },
      '4': { context: 'intentional', lastReportMs: T0 },
    });
  });

  it('responds { ok: false } to a rejected message and writes nothing', async () => {
    const platform = await installed();
    const before = await stored(platform);
    const alarmsBefore = platform.alarms.names();
    const writes = trackWrites(platform);
    platform.clock.advance(MINUTE);

    // A Control_Message from a tab, a report from a sub-frame, and junk.
    expect(await send(platform, START_FOCUS, tab(platform, 1))).toEqual(REJECTED);
    expect(await send(platform, report('passive'), tab(platform, 1, 1))).toEqual(REJECTED);
    expect(await send(platform, null, popup(platform))).toEqual(REJECTED);

    expect(writes).toEqual([]);
    expect(await stored(platform)).toEqual(before);
    expect(platform.alarms.names()).toEqual(alarmsBefore);
  });

  it('responds { ok: true, state } with exactly the stored state', async () => {
    const platform = await installed();
    const writes = trackWrites(platform);
    platform.clock.advance(MINUTE);

    const message = updateSettings({ calmEffects: true });
    const state = okState(await send(platform, message, popup(platform)));

    expect(state.settings.calmEffects).toBe(true);
    expect(state.settledAtMs).toBe(T0 + MINUTE);
    expect(await stored(platform)).toEqual(state);
    expect(writes).toHaveLength(1);
  });

  it('sets the focus-end alarm at the Session_End and clears it on cancel', async () => {
    const platform = await installed();
    platform.clock.advance(MINUTE);

    const started = okState(await send(platform, START_FOCUS, popup(platform)));
    expect(started.focus).toEqual({
      status: 'running',
      startedAtMs: T0 + MINUTE,
      lengthMs: SESSION_MS,
    });
    expect(platform.alarms.info(FOCUS_ALARM)).toEqual({ when: T0 + MINUTE + SESSION_MS });

    platform.clock.advance(MINUTE);
    const cancelled = okState(await send(platform, CANCEL_FOCUS, popup(platform)));
    expect(cancelled.focus?.status).toBe('abandoned');
    expect(platform.alarms.names()).not.toContain(FOCUS_ALARM);
  });

  it('applies the focus bonus once when focus-end fires after the Session_End', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    await platform.storage.set(STATE_KEY, { ...freshState(T0), signal: 30 });
    startWorker(platform);
    okState(await send(platform, START_FOCUS, popup(platform)));

    platform.clock.set(T0 + SESSION_MS);
    platform.alarms.fire(FOCUS_ALARM);
    await flush();

    // 25 minutes away refill 25 points, then the bonus adds 40.
    const completed = await stored(platform);
    expect(completed.signal).toBeCloseTo(95, 9);
    expect(completed.focus?.status).toBe('completed');
    expect(platform.alarms.names()).not.toContain(FOCUS_ALARM);

    // A repeated focus-end and a later tick add no second bonus.
    platform.alarms.fire(FOCUS_ALARM);
    await flush();
    expect((await stored(platform)).signal).toBeCloseTo(95, 9);
    platform.clock.advance(MINUTE);
    platform.alarms.fire(TICK_ALARM);
    await flush();
    expect((await stored(platform)).signal).toBeCloseTo(96, 9);
  });

  it('ignores an alarm with any other name', async () => {
    const platform = await installed();
    const before = await stored(platform);
    const alarmsBefore = platform.alarms.names();
    const writes = trackWrites(platform);
    platform.clock.advance(MINUTE);

    platform.alarms.fire('something-else');
    await flush();

    expect(writes).toEqual([]);
    expect(await stored(platform)).toEqual(before);
    expect(platform.alarms.names()).toEqual(alarmsBefore);
  });

  it('drops an event whose read or write fails and handles the next one', async () => {
    const platform = await installed();

    platform.storage.failNextRead();
    expect(await send(platform, GET_STATE, popup(platform))).toEqual(REJECTED);
    okState(await send(platform, GET_STATE, popup(platform)));

    platform.storage.failNextWrite();
    expect(await send(platform, START_FOCUS, popup(platform))).toEqual(REJECTED);
    // Nothing was stored and the Focus_Alarm was not set for the dropped event.
    expect((await stored(platform)).focus).toBeNull();
    expect(platform.alarms.names()).not.toContain(FOCUS_ALARM);

    const started = okState(await send(platform, START_FOCUS, popup(platform)));
    expect(started.focus?.status).toBe('running');
    expect(await stored(platform)).toEqual(started);
  });

  it('still creates the tick alarm when the install read fails', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    startWorker(platform);

    platform.storage.failNextRead();
    platform.runtime.fireInstalled();
    await flush();
    expect(await platform.storage.get(STATE_KEY)).toBeUndefined();
    expect(platform.alarms.info(TICK_ALARM)).toEqual({ periodInMinutes: 0.5 });

    platform.runtime.fireStartup();
    await flush();
    expect(await stored(platform)).toEqual(freshState(T0));
  });

  it('never sends a message through runtime.sendMessage', async () => {
    const platform = await installed();
    platform.runtime.fireStartup();
    await send(platform, report('passive'), tab(platform, 2));
    await send(platform, START_FOCUS, popup(platform));
    await send(platform, updateSettings({ demoMode: true }), popup(platform));
    await send(platform, { type: 'set-signal', signal: 10 }, popup(platform));
    await send(platform, report('untracked', false), tab(platform, 2));
    await send(platform, CANCEL_FOCUS, popup(platform));
    await send(platform, { type: 'nonsense' }, popup(platform));
    platform.clock.advance(MINUTE);
    platform.alarms.fire(TICK_ALARM);
    platform.alarms.fire(FOCUS_ALARM);
    platform.alarms.fire('something-else');
    await flush();

    expect(platform.runtime.sent).toEqual([]);
  });

  it('drops the tab entry when the departing old document reports hidden', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    await platform.storage.set(STATE_KEY, { ...freshState(T0), signal: 50 });
    startWorker(platform);
    // The sender values Chromium 159 gave when a tab went from YouTube to example.org.
    const tabId = 1869914194;
    const top: Sender = {
      id: platform.runtime.id,
      tab: { id: tabId },
      frameId: 0,
      documentLifecycle: 'active',
    };
    const departing: Sender = {
      id: platform.runtime.id,
      tab: { id: tabId },
      frameId: 3,
      documentLifecycle: 'pending_deletion',
    };

    const viewing = okState(await send(platform, report('passive'), top));
    expect(viewing.tabs).toEqual({ [String(tabId)]: { context: 'passive', lastReportMs: T0 } });

    platform.clock.advance(10_000);
    const first = await send(platform, report('passive', false), departing);
    const second = await send(platform, report('passive', false), departing);
    expect(first.ok).toBe(true);
    const left = okState(second);
    expect(left.tabs).toEqual({});
    expect(await stored(platform)).toEqual(left);

    // With no tracked tab left, a minute later the signal has refilled, not drained.
    platform.clock.advance(MINUTE);
    const later = okState(await send(platform, GET_STATE, popup(platform)));
    expect(later.signal).toBeGreaterThan(left.signal);
    expect(later.signal).toBeCloseTo(left.signal + 1, 9);
  });

  it('never adds a tab entry for a viewing report from a departing document', async () => {
    const platform = await installed();
    for (const frameId of [0, 3]) {
      const departing: Sender = {
        id: platform.runtime.id,
        tab: { id: 5 },
        frameId,
        documentLifecycle: 'pending_deletion',
      };
      const state = okState(await send(platform, report('passive'), departing));
      expect(state.tabs).toEqual({});
    }
    expect((await stored(platform)).tabs).toEqual({});
  });

  it('continues from storage alone in a fresh worker over the same storage', async () => {
    const first = await installed();
    okState(await send(first, report('passive'), tab(first, 7)));
    const before = await stored(first);

    // Chrome stopped the worker; a new one starts with nothing but the storage.
    const second: FakePlatform = {
      ...fakePlatform({ nowMs: T0 + 10_000 }),
      storage: first.storage,
    };
    startWorker(second);
    const state = okState(await send(second, GET_STATE, popup(second)));

    expect(state).toEqual(settle(before, T0 + 10_000));
    expect(state.signal).toBeCloseTo(100 - (4 * 10) / 60, 9);
    expect(state.tabs).toEqual({ '7': { context: 'passive', lastReportMs: T0 } });
    expect(await stored(second)).toEqual(state);
  });
});
