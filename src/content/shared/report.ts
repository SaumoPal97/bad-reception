import { HEARTBEAT_MS } from '../../engine';
import {
  initialTabState,
  reduceTab,
  type Classification,
  type Intent,
  type TabState,
} from '../../intent';
import type { Platform } from '../../platform';
import type { Cancel, PageEnv } from './page';

/** How often the URL is checked for an in-page navigation while the document is visible. */
export const URL_POLL_MS = 250;

/** The Page_Report a content script sends. The worker rejects any extra field. */
export interface ReportMessage {
  readonly type: 'report';
  readonly intent: Intent;
  readonly visible: boolean;
}

/** A started reporter, which its owner can stop. */
export interface Reporter {
  /** The page's current Classification, from the latest URL the reporter has seen. */
  classification(): Classification;
  /** Stops every timer and listener. Sends nothing and calls no callback. Idempotent. */
  stop(): void;
}

/** Matches Chrome's error for a content script whose extension was reloaded or removed. */
const CONTEXT_INVALIDATED = /extension context invalidated/i;

/** The message of an error-like value, or null when it has none. */
function errorMessage(error: unknown): string | null {
  if (typeof error === 'string') return error;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const { message } = error;
    return typeof message === 'string' ? message : null;
  }
  return null;
}

/** True when `error` says the extension context is invalid. Never throws. */
function isContextInvalidated(error: unknown): boolean {
  try {
    const message = errorMessage(error);
    return message !== null && CONTEXT_INVALIDATED.test(message);
  } catch {
    return false;
  }
}

/**
 * True while the runtime still has an extension id. Chrome clears
 * `chrome.runtime.id` once the context is invalidated, and reading it may
 * then throw; both count as a dead context.
 */
function contextAlive(platform: Platform): boolean {
  try {
    const id: unknown = platform.runtime.id;
    return typeof id === 'string' && id !== '';
  } catch {
    return false;
  }
}

/**
 * Starts the reporter for a content script: it tracks the page's
 * Classification and sends Page_Reports to the service worker.
 *
 * Invariants:
 * - keeps one TabState, starting from `initialTabState`; every URL it reads
 *   from `page.url()` goes through `reduceTab`, and `classification()` is the
 *   TabState's Classification;
 * - every message sent is exactly `{ type: 'report', intent, visible }` with
 *   the current Classification's intent, and `visible` is `page.isVisible()`
 *   (the visibility state only, never window focus), except after `pagehide`,
 *   where it is false;
 * - sends one report on start; while visible, checks the URL every
 *   URL_POLL_MS and sends a report when the TabState changed, so an in-page
 *   navigation is reported within 1000 ms; sends a report every HEARTBEAT_MS
 *   while visible and no heartbeat while hidden; on `visibilitychange` it
 *   re-checks the URL, sends a report and starts or stops both timers; on
 *   `pagehide` it stops both timers and sends a report with `visible` false;
 *   on `pageshow` with `persisted` true (a back-forward cache restore) it
 *   re-checks the URL, sends a report and restarts the timers if visible;
 * - when `platform.runtime.id` is missing, or a send throws or rejects with an
 *   error whose message contains "Extension context invalidated" (any case),
 *   it stops every timer and listener and calls `onContextInvalidated` exactly
 *   once; an error thrown by that callback is swallowed;
 * - any other send failure drops that one report and changes nothing else;
 * - no send failure becomes an uncaught error or unhandled rejection;
 * - after `stop()` or invalidation no timer or page listener remains and
 *   nothing more is sent;
 * - touches no DOM, `window`, timer or `chrome` global; the page and the
 *   runtime come in as arguments.
 */
export function startReporter(
  platform: Platform,
  page: PageEnv,
  onContextInvalidated: () => void,
): Reporter {
  let tab: TabState = initialTabState;
  let stopped = false;
  let poll: Cancel | null = null;
  let heartbeat: Cancel | null = null;
  const listeners: Cancel[] = [];

  /** Feeds the current URL to the TabState; true when the TabState changed. */
  const checkUrl = (): boolean => {
    const next = reduceTab(tab, page.url());
    const changed = next !== tab;
    tab = next;
    return changed;
  };

  const stopTimers = (): void => {
    if (poll !== null) {
      poll();
      poll = null;
    }
    if (heartbeat !== null) {
      heartbeat();
      heartbeat = null;
    }
  };

  const shutDown = (): void => {
    stopped = true;
    stopTimers();
    for (const cancel of listeners.splice(0)) cancel();
  };

  const invalidate = (): void => {
    if (stopped) return;
    shutDown();
    try {
      onContextInvalidated();
    } catch {
      // The content script is already dead; nothing is left to report the error to.
    }
  };

  const fail = (error: unknown): void => {
    if (isContextInvalidated(error)) invalidate();
    // Any other failure drops this one report; the next report or heartbeat follows.
  };

  const send = (visible: boolean): void => {
    if (stopped) return;
    if (!contextAlive(platform)) {
      invalidate();
      return;
    }
    const message: ReportMessage = { type: 'report', intent: tab.classification.intent, visible };
    let pending: Promise<unknown>;
    try {
      pending = platform.runtime.sendMessage(message);
    } catch (error) {
      fail(error);
      return;
    }
    Promise.resolve(pending).then(undefined, fail);
  };

  const onPoll = (): void => {
    if (stopped) return;
    if (checkUrl()) send(page.isVisible());
  };

  const onHeartbeat = (): void => {
    if (stopped) return;
    checkUrl();
    send(page.isVisible());
  };

  const startTimers = (): void => {
    if (stopped) return;
    if (poll === null) poll = page.repeat(onPoll, URL_POLL_MS);
    if (heartbeat === null) heartbeat = page.repeat(onHeartbeat, HEARTBEAT_MS);
  };

  const syncTimers = (): void => {
    if (page.isVisible()) startTimers();
    else stopTimers();
  };

  listeners.push(
    page.onVisibilityChange(() => {
      if (stopped) return;
      checkUrl();
      syncTimers();
      send(page.isVisible());
    }),
    page.onPageHide(() => {
      if (stopped) return;
      stopTimers();
      send(false);
    }),
    page.onPageShow((persisted) => {
      if (stopped || !persisted) return;
      checkUrl();
      syncTimers();
      send(page.isVisible());
    }),
  );

  checkUrl();
  syncTimers();
  send(page.isVisible());

  return {
    classification: () => tab.classification,
    stop() {
      if (stopped) return;
      shutDown();
    },
  };
}
