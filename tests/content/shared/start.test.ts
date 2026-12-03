import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { mountEffects, type EffectsHook, type Mode } from '../../../src/content/shared/mount';
import type { Cancel } from '../../../src/content/shared/page';
import {
  READING_INTERVAL_MS,
  type ReadingSource,
} from '../../../src/content/shared/reading-source';
import type { SignalReading } from '../../../src/content/shared/reading';
import { startContentScript, type ContentScript } from '../../../src/content/shared/start';
import { freshState } from '../../../src/engine';
import { fakePlatform, type FakePlatform } from '../../../src/platform';
import { FakePage } from './fake-page';

const HOME = 'https://www.youtube.com/';
const WATCH = 'https://www.youtube.com/watch?v=abc123';
const INVALIDATED = new Error('Extension context invalidated.');

/** Lets pending storage reads and send rejections settle. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

describe('startContentScript', () => {
  let platform: FakePlatform;
  let page: FakePage;
  let cleanup: Mock<() => void>;
  let hook: Mock<EffectsHook>;
  let script: ContentScript | null;

  beforeEach(() => {
    vi.useFakeTimers();
    platform = fakePlatform();
    page = new FakePage(HOME);
    cleanup = vi.fn<() => void>();
    hook = vi.fn<EffectsHook>(() => cleanup);
    script = null;
  });

  afterEach(() => {
    script?.stop();
    vi.useRealTimers();
  });

  it('calls the hook once with the Mode and a working Reading_Source', async () => {
    await platform.storage.set('state', { ...freshState(0), signal: 40 });
    script = startContentScript('phone', platform, page, hook);

    expect(hook).toHaveBeenCalledTimes(1);
    const call = hook.mock.calls[0];
    expect(call).toBeDefined();
    if (call === undefined) return;
    const [mode, source] = call;
    expect(mode).toBe<Mode>('phone');

    await flush();
    expect(source.current().signal).toBe(40);
    expect(source.settings()).toEqual({ calmEffects: false, muteEffectsSound: false });
    expect(source.classification()).toMatchObject({ intent: 'passive', surface: 'home' });

    page.setUrl(WATCH);
    await vi.advanceTimersByTimeAsync(1000);
    expect(source.classification()).toMatchObject({ surface: 'watch' });

    const readings: SignalReading[] = [];
    const unsubscribe = source.subscribe((reading) => readings.push(reading));
    await vi.advanceTimersByTimeAsync(2 * READING_INTERVAL_MS);
    expect(readings).toHaveLength(2);
    unsubscribe();

    expect(platform.runtime.sent.length).toBeGreaterThan(0);
    expect(hook).toHaveBeenCalledTimes(1);
    expect(cleanup).not.toHaveBeenCalled();
  });

  it('on context invalidation stops the reporter and the Reading_Source and cleans up once', async () => {
    script = startContentScript('tv', platform, page, hook);
    const source = hook.mock.calls[0]?.[1];
    expect(source).toBeDefined();
    const readings: SignalReading[] = [];
    source?.subscribe((reading) => readings.push(reading));

    platform.runtime.rejectSendMessage(INVALIDATED);
    page.fireVisibilityChange();
    page.fireVisibilityChange();
    await flush();

    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(page.activeIntervals).toBe(0);
    expect(page.listenerCount).toBe(0);

    const sent = platform.runtime.sent.length;
    const notified = readings.length;
    await vi.advanceTimersByTimeAsync(10 * READING_INTERVAL_MS);
    await platform.storage.set('state', { ...freshState(0), signal: 10 });
    await flush();
    expect(readings).toHaveLength(notified);
    expect(platform.runtime.sent).toHaveLength(sent);

    script.stop();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('starts neither the Reading_Source nor the hook when the context is dead at start', () => {
    Object.defineProperty(platform.runtime, 'id', { get: () => undefined });
    expect(() => {
      script = startContentScript('tv', platform, page, hook);
    }).not.toThrow();
    expect(hook).not.toHaveBeenCalled();
    expect(platform.runtime.sent).toHaveLength(0);
    expect(page.activeIntervals).toBe(0);
    expect(page.listenerCount).toBe(0);
    script?.stop();
  });

  it('runs the cleanup once on stop and swallows a throwing cleanup', () => {
    cleanup.mockImplementation(() => {
      throw new Error('cleanup failed');
    });
    script = startContentScript('tv', platform, page, hook);
    expect(() => script?.stop()).not.toThrow();
    script.stop();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(page.activeIntervals).toBe(0);
    expect(page.listenerCount).toBe(0);
  });

  it('works with the default hook and leaves nothing running after stop', () => {
    script = startContentScript('phone', platform, page);
    expect(platform.runtime.sent).toHaveLength(1);
    script.stop();
    expect(page.activeIntervals).toBe(0);
    expect(page.listenerCount).toBe(0);
  });
});

/** A FakePage that counts every call to a `PageEnv` method. */
class CountingPage extends FakePage {
  calls = 0;

  isVisible(): boolean {
    this.calls += 1;
    return super.isVisible();
  }

  url(): string {
    this.calls += 1;
    return super.url();
  }

  onVisibilityChange(listener: () => void): Cancel {
    this.calls += 1;
    return super.onVisibilityChange(listener);
  }

  onPageHide(listener: (persisted: boolean) => void): Cancel {
    this.calls += 1;
    return super.onPageHide(listener);
  }

  onPageShow(listener: (persisted: boolean) => void): Cancel {
    this.calls += 1;
    return super.onPageShow(listener);
  }

  repeat(callback: () => void, periodMs: number): Cancel {
    this.calls += 1;
    return super.repeat(callback, periodMs);
  }
}

/** Wraps `source` so every method call is recorded by name. */
function recordingSource(source: ReadingSource, touched: string[]): ReadingSource {
  return {
    current: () => {
      touched.push('current');
      return source.current();
    },
    classification: () => {
      touched.push('classification');
      return source.classification();
    },
    settings: () => {
      touched.push('settings');
      return source.settings();
    },
    subscribe: (listener) => {
      touched.push('subscribe');
      return source.subscribe(listener);
    },
  };
}

describe('mountEffects', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each<Mode>(['tv', 'phone'])(
    'in %s mode without a DOM subscribes once, follows notifications and cleans up once',
    async (mode) => {
      vi.useFakeTimers();
      const platform = fakePlatform();
      const page = new CountingPage(mode === 'tv' ? WATCH : 'https://x.com/home');
      const touched: string[] = [];
      let pageCallsDuringHook = -1;
      const hook: { cleanup: (() => void) | null } = { cleanup: null };

      const script = startContentScript(mode, platform, page, (hookMode, source) => {
        const before = page.calls;
        const intervals = page.activeIntervals;
        const listeners = page.listenerCount;
        const result = mountEffects(hookMode, recordingSource(source, touched));
        pageCallsDuringHook = page.calls - before;
        expect(page.activeIntervals).toBe(intervals);
        expect(page.listenerCount).toBe(listeners);
        if (typeof result === 'function') hook.cleanup = result;
        return result;
      });

      // The hook adds no page listener or timer of its own and subscribes exactly once.
      expect(pageCallsDuringHook).toBe(0);
      expect(touched.filter((name) => name === 'subscribe')).toHaveLength(1);
      const cleanup = hook.cleanup;
      expect(cleanup).not.toBeNull();
      if (cleanup === null) return;

      // Each notification reads the settings and the Classification, and nothing throws.
      await platform.storage.set('state', { ...freshState(0), signal: 30 });
      await vi.advanceTimersByTimeAsync(2 * READING_INTERVAL_MS);
      expect(touched).toContain('settings');
      expect(touched).toContain('classification');

      // After the cleanup no notification reaches the hook, and a second call does nothing.
      expect(() => cleanup()).not.toThrow();
      const seen = touched.length;
      await vi.advanceTimersByTimeAsync(4 * READING_INTERVAL_MS);
      expect(touched).toHaveLength(seen);
      expect(() => cleanup()).not.toThrow();

      script.stop();
      expect(page.activeIntervals).toBe(0);
      expect(page.listenerCount).toBe(0);
    },
  );
});
