import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { URL_POLL_MS, startReporter, type Reporter } from '../../../src/content/shared/report';
import { HEARTBEAT_MS } from '../../../src/engine';
import { FakeRuntime, fakePlatform, type FakePlatform, type Platform } from '../../../src/platform';
import { FakePage } from './fake-page';

const HOME = 'https://www.youtube.com/';
const WATCH = 'https://www.youtube.com/watch?v=abc123';
const INVALIDATED = new Error('Extension context invalidated.');

function report(intent: string, visible: boolean): unknown {
  return { type: 'report', intent, visible };
}

/** A runtime whose `sendMessage` throws synchronously instead of rejecting. */
class ThrowingRuntime extends FakeRuntime {
  sendMessage(message: unknown): Promise<unknown> {
    this.sent.push(message);
    throw INVALIDATED;
  }
}

describe('startReporter', () => {
  let platform: FakePlatform;
  let page: FakePage;
  let onInvalidated: Mock<() => void>;
  let reporter: Reporter | null;

  beforeEach(() => {
    vi.useFakeTimers();
    platform = fakePlatform();
    page = new FakePage(HOME);
    onInvalidated = vi.fn<() => void>();
    reporter = null;
  });

  afterEach(() => {
    reporter?.stop();
    vi.useRealTimers();
  });

  it('sends a report on start with the intent and the visibility state', () => {
    reporter = startReporter(platform, page, onInvalidated);
    expect(platform.runtime.sent).toEqual([report('passive', true)]);
    expect(reporter.classification().surface).toBe('home');
    reporter.stop();

    const hidden = new FakePage(WATCH, false);
    const other = fakePlatform();
    reporter = startReporter(other, hidden, onInvalidated);
    expect(other.runtime.sent).toEqual([report('intentional', false)]);
    expect(hidden.activeIntervals).toBe(0);
  });

  it('reports an in-page navigation from home to watch within 1000 ms as passive', async () => {
    reporter = startReporter(platform, page, onInvalidated);
    page.setUrl(WATCH);
    await vi.advanceTimersByTimeAsync(1000);
    expect(platform.runtime.sent).toEqual([report('passive', true), report('passive', true)]);
    expect(reporter.classification()).toMatchObject({ intent: 'passive', surface: 'watch' });

    await vi.advanceTimersByTimeAsync(5 * URL_POLL_MS);
    expect(platform.runtime.sent).toHaveLength(2);
  });

  it('sends a heartbeat every 10 s while visible and none while hidden', async () => {
    reporter = startReporter(platform, page, onInvalidated);
    await vi.advanceTimersByTimeAsync(3 * HEARTBEAT_MS);
    expect(platform.runtime.sent).toHaveLength(4);

    page.setVisible(false);
    expect(platform.runtime.sent.at(-1)).toEqual(report('passive', false));
    expect(page.activeIntervals).toBe(0);
    await vi.advanceTimersByTimeAsync(6 * HEARTBEAT_MS);
    expect(platform.runtime.sent).toHaveLength(5);

    page.setVisible(true);
    expect(platform.runtime.sent.at(-1)).toEqual(report('passive', true));
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(platform.runtime.sent).toHaveLength(7);
  });

  it('re-checks the URL on visibilitychange', () => {
    page = new FakePage(HOME, false);
    reporter = startReporter(platform, page, onInvalidated);
    page.setUrl('https://www.youtube.com/results?search_query=cats');
    page.setVisible(true);
    expect(platform.runtime.sent.at(-1)).toEqual(report('intentional', true));
  });

  it('sends a report with visible false on pagehide and stops the timers', async () => {
    reporter = startReporter(platform, page, onInvalidated);
    page.firePageHide(true);
    expect(platform.runtime.sent.at(-1)).toEqual(report('passive', false));
    expect(page.activeIntervals).toBe(0);
    await vi.advanceTimersByTimeAsync(2 * HEARTBEAT_MS);
    expect(platform.runtime.sent).toHaveLength(2);
  });

  it('reports again on a pageshow from the back-forward cache only', async () => {
    reporter = startReporter(platform, page, onInvalidated);
    page.firePageHide(true);
    page.firePageShow(false);
    expect(platform.runtime.sent).toHaveLength(2);

    page.firePageShow(true);
    expect(platform.runtime.sent).toHaveLength(3);
    expect(platform.runtime.sent.at(-1)).toEqual(report('passive', true));
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(platform.runtime.sent).toHaveLength(4);
  });

  it('stops everything and calls the callback once when the context is invalidated', async () => {
    reporter = startReporter(platform, page, onInvalidated);
    platform.runtime.rejectSendMessage(INVALIDATED);
    page.fireVisibilityChange();
    page.fireVisibilityChange();
    await vi.advanceTimersByTimeAsync(0);

    expect(onInvalidated).toHaveBeenCalledTimes(1);
    expect(page.activeIntervals).toBe(0);
    expect(page.listenerCount).toBe(0);

    const sent = platform.runtime.sent.length;
    page.setUrl(WATCH);
    page.firePageHide(true);
    page.firePageShow(true);
    await vi.advanceTimersByTimeAsync(3 * HEARTBEAT_MS);
    expect(platform.runtime.sent).toHaveLength(sent);
    expect(onInvalidated).toHaveBeenCalledTimes(1);
  });

  it('matches the invalidated message in any case', async () => {
    reporter = startReporter(platform, page, onInvalidated);
    platform.runtime.rejectSendMessage(new Error('EXTENSION CONTEXT INVALIDATED'));
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(onInvalidated).toHaveBeenCalledTimes(1);
    expect(page.activeIntervals).toBe(0);
  });

  it('treats a synchronous throw and a missing runtime id as an invalidated context', () => {
    const throwing: Platform = { ...platform, runtime: new ThrowingRuntime() };
    reporter = startReporter(throwing, page, onInvalidated);
    expect(onInvalidated).toHaveBeenCalledTimes(1);
    expect(page.activeIntervals).toBe(0);
    expect(page.listenerCount).toBe(0);

    const second = vi.fn<() => void>();
    const other = fakePlatform();
    Object.defineProperty(other.runtime, 'id', { get: () => undefined });
    const otherPage = new FakePage(HOME);
    reporter = startReporter(other, otherPage, second);
    expect(second).toHaveBeenCalledTimes(1);
    expect(other.runtime.sent).toHaveLength(0);
    expect(otherPage.activeIntervals).toBe(0);
    expect(otherPage.listenerCount).toBe(0);
  });

  it('drops a report that fails for another reason and sends the next heartbeat', async () => {
    reporter = startReporter(platform, page, onInvalidated);
    platform.runtime.rejectSendMessage(
      new Error('Could not establish connection. Receiving end does not exist.'),
      1,
    );
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(platform.runtime.sent).toHaveLength(2);
    expect(onInvalidated).not.toHaveBeenCalled();
    expect(page.activeIntervals).toBe(2);

    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(platform.runtime.sent).toHaveLength(3);
    expect(page.listenerCount).toBe(3);
  });

  it('removes every timer and listener on stop', async () => {
    reporter = startReporter(platform, page, onInvalidated);
    reporter.stop();
    reporter.stop();
    expect(page.activeIntervals).toBe(0);
    expect(page.listenerCount).toBe(0);
    page.setVisible(false);
    await vi.advanceTimersByTimeAsync(2 * HEARTBEAT_MS);
    expect(platform.runtime.sent).toHaveLength(1);
    expect(onInvalidated).not.toHaveBeenCalled();
  });
});
