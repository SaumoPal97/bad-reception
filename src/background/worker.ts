import { freshState, repairState, type StoredState } from '../engine';
import type { Platform, Sender } from '../platform';
import { badgeFor } from './badge';
import { reduceEvent, type Event } from './events';
import { validateMessage, validatePhoneWindowRequest } from './messages';
import { planPhoneWindow, type PhoneWindowRequest } from './phone-window';

/** The one storage key the Stored_State lives under. */
export const STATE_KEY = 'state';

/** The repeating alarm that keeps the stored signal fresh. */
export const TICK_ALARM = 'tick';

/** The one-shot alarm set for a running session's Session_End. */
export const FOCUS_ALARM = 'focus-end';

/** The Tick_Alarm's period: 30 seconds, the shortest Chrome allows. */
export const TICK_PERIOD_MINUTES = 0.5;

/** What the worker sends back for a message. */
export type WorkerResponse =
  | { readonly ok: true; readonly state: StoredState }
  | { readonly ok: false };

const REJECTED: WorkerResponse = { ok: false };

/** What the worker sends back for an accepted Phone_Window_Request. */
export interface PhoneWindowResponse {
  readonly ok: true;
  /** True when the tab was moved into a new Phone_Window. */
  readonly moved: boolean;
}

/**
 * Moves the request's tab into a Phone_Window when its window is `normal`. Reads and
 * writes no storage. Never rejects: a missing adapter, a window that cannot be read
 * and a failed move all leave the tab where it is.
 */
async function movePhoneWindow(
  platform: Platform,
  request: PhoneWindowRequest,
): Promise<PhoneWindowResponse> {
  const windows = platform.windows;
  if (windows === undefined) return { ok: true, moved: false };
  try {
    const plan = planPhoneWindow(request, await windows.get(request.windowId));
    if (plan === null) return { ok: true, moved: false };
    await windows.create(plan);
    return { ok: true, moved: true };
  } catch {
    return { ok: true, moved: false };
  }
}

/** One unit of work for the queue. */
type Job =
  | { readonly kind: 'message'; readonly message: unknown; readonly sender: Sender }
  | { readonly kind: 'alarm'; readonly event: Event }
  | { readonly kind: 'lifecycle' };

/**
 * Sets the Focus_Alarm for a running session's Session_End, or clears it when
 * no session is running. Never rejects: a failing alarms call is swallowed, and
 * the Tick_Alarm and the Settler still complete the session on time.
 */
async function syncFocusAlarm(platform: Platform, state: StoredState): Promise<void> {
  try {
    const focus = state.focus;
    if (focus !== null && focus.status === 'running') {
      const when = focus.startedAtMs + focus.lengthMs;
      if (Number.isFinite(when)) {
        await platform.alarms.create(FOCUS_ALARM, { when });
      }
    } else {
      await platform.alarms.clear(FOCUS_ALARM);
    }
  } catch {
    // An alarm failure must not drop the event; the stored state is already written.
  }
}

/**
 * Shows the written state's signal on the toolbar icon: badge text, badge colour and
 * title from `badgeFor`. Never rejects: without an action adapter nothing is drawn, and
 * every error from the action API is swallowed, so a badge failure never drops an event.
 */
async function syncBadge(platform: Platform, state: StoredState): Promise<void> {
  const action = platform.action;
  if (action === undefined) return;
  try {
    const badge = badgeFor(state);
    await Promise.all([
      action.setBadgeText(badge.text).catch(() => undefined),
      action.setBadgeBackgroundColor(badge.colour).catch(() => undefined),
      action.setTitle(badge.title).catch(() => undefined),
    ]);
  } catch {
    // The badge is a convenience; the stored state is already written.
  }
}

/** Creates the Tick_Alarm when it does not exist. Never rejects. */
async function ensureTickAlarm(platform: Platform): Promise<void> {
  try {
    const existing = await platform.alarms.get(TICK_ALARM);
    if (existing === null) {
      await platform.alarms.create(TICK_ALARM, { periodInMinutes: TICK_PERIOD_MINUTES });
    }
  } catch {
    // Retried on the next install or startup.
  }
}

/**
 * Handles one job from storage alone: read, repair, (validate), reduce, write,
 * sync the Focus_Alarm. Resolves with the response; rejects only on an
 * unexpected error, which the caller turns into `{ ok: false }`.
 */
async function runJob(platform: Platform, job: Job): Promise<WorkerResponse> {
  const nowMs = platform.clock.now();

  let stored: unknown;
  try {
    stored = await platform.storage.get(STATE_KEY);
  } catch {
    return REJECTED;
  }

  let next: StoredState;
  if (job.kind === 'lifecycle' && stored === undefined) {
    next = freshState(nowMs);
  } else {
    const repaired = repairState(stored, nowMs);
    let event: Event | null;
    if (job.kind === 'message') {
      event = validateMessage(job.message, job.sender, platform.runtime.id);
    } else if (job.kind === 'alarm') {
      event = job.event;
    } else {
      event = { kind: 'tick' };
    }
    if (event === null) {
      return REJECTED;
    }
    next = reduceEvent(repaired, event, nowMs).state;
  }

  try {
    await platform.storage.set(STATE_KEY, next);
  } catch {
    return REJECTED;
  }

  await syncFocusAlarm(platform, next);
  await syncBadge(platform, next);
  return { ok: true, state: next };
}

/** Calls `respond`, swallowing any error (for example a closed message channel). */
function safeRespond(
  respond: (response: unknown) => void,
  response: WorkerResponse | PhoneWindowResponse,
): void {
  try {
    respond(response);
  } catch {
    // The sender has gone away; nothing to do.
  }
}

/**
 * Starts the service worker: wires the Event_Reducer and the Message_Validator
 * to the platform adapters.
 *
 * Invariants:
 * - registers the `runtime.onMessage`, `alarms.onAlarm`, `runtime.onInstalled`
 *   and `runtime.onStartup` listeners synchronously, before this function
 *   returns and before any `await`;
 * - holds no Stored_State, signal, tab or session value in memory between
 *   events: the only state kept is the tail of the promise queue, which carries
 *   no signal data, so Chrome may stop the worker at any time with no loss;
 * - handles every event one at a time, in the order received, through that one
 *   queue; each event takes one clock reading, reads `state`, repairs it with
 *   that reading, (for a message) validates it, reduces it with the same
 *   reading, writes `state`, then sets the `focus-end` alarm at the Session_End
 *   when a session is running or clears it otherwise, and only then responds;
 * - a rejected message gets `{ ok: false }` and nothing is written; an accepted
 *   one gets `{ ok: true, state }` with exactly the state written;
 * - a storage read or write failure drops that event (no write after a failed
 *   read, no alarm change after a failed write), responds `{ ok: false }` to a
 *   message, and later events still run; no error or rejection ever escapes a
 *   listener or the queue, including errors from the alarm adapter;
 * - install and startup write the fresh state when nothing is stored, otherwise
 *   repair and settle the stored state (keeping its signal, tabs, focus and
 *   settings), and then create the `tick` alarm every 0.5 minutes when
 *   `alarms.get('tick')` finds none, even if the storage step failed;
 * - the `tick` and `focus-end` alarms only settle; any other alarm is ignored;
 * - the message listener returns `true` so the response is sent asynchronously;
 * - a message that `validatePhoneWindowRequest` accepts is queued like any other
 *   event but reads and writes no storage: the sender's window is read through
 *   `platform.windows`, the tab is moved with `planPhoneWindow`'s plan only when
 *   that window is `normal`, at most once per request, and the response is
 *   `{ ok: true, moved }`; every error there is swallowed and leaves the tab
 *   where it is; any other message goes through `validateMessage` as before;
 * - after every successful write of `state` (every accepted message, the `tick` and
 *   `focus-end` alarms, install and startup) the toolbar icon is refreshed from the
 *   written state through `badgeFor` and `platform.action`; nothing is drawn after a
 *   failed read or write, and every action error is swallowed;
 * - never sends a message to a tab or anywhere else.
 */
export function startWorker(platform: Platform): void {
  let queue: Promise<void> = Promise.resolve();

  const enqueue = (work: () => Promise<void>): void => {
    queue = queue.then(work).catch(() => {
      // Each job catches its own errors; this keeps the queue alive regardless.
    });
  };

  const runSafely = async (job: Job): Promise<WorkerResponse> => {
    try {
      return await runJob(platform, job);
    } catch {
      return REJECTED;
    }
  };

  platform.runtime.onMessage((message, sender, respond) => {
    const phoneWindow = validatePhoneWindowRequest(message, sender);
    enqueue(async () => {
      if (phoneWindow !== null) {
        safeRespond(respond, await movePhoneWindow(platform, phoneWindow));
        return;
      }
      const response = await runSafely({ kind: 'message', message, sender });
      safeRespond(respond, response);
    });
    return true;
  });

  platform.alarms.onAlarm((name) => {
    if (name !== TICK_ALARM && name !== FOCUS_ALARM) {
      return;
    }
    const event: Event = name === TICK_ALARM ? { kind: 'tick' } : { kind: 'focus-end' };
    enqueue(async () => {
      await runSafely({ kind: 'alarm', event });
    });
  });

  const onLifecycle = (): void => {
    enqueue(async () => {
      await runSafely({ kind: 'lifecycle' });
      await ensureTickAlarm(platform);
    });
  };

  platform.runtime.onInstalled(onLifecycle);
  platform.runtime.onStartup(onLifecycle);
}
