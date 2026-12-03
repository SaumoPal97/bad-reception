import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildReading, type SignalReading } from '../../../src/content/shared/reading';
import {
  READING_INTERVAL_MS,
  startReadingSource,
  type ReadingSource,
} from '../../../src/content/shared/reading-source';
import { freshState, type StoredState } from '../../../src/engine';
import { UNTRACKED, classify, type Classification } from '../../../src/intent';
import {
  fakePlatform,
  type FakePlatform,
  type Platform,
  type StorageArea,
  type StorageChange,
  type StorageChangeListener,
} from '../../../src/platform';
import { FakePage } from './fake-page';

const T0 = 1_700_000_000_000;

function stateWithSignal(signal: number, calmEffects = false): StoredState {
  return {
    version: 1,
    signal,
    settledAtMs: T0,
    tabs: {},
    focus: null,
    focusAbandonedBy: null,
    settings: {
      demoMode: false,
      calmEffects,
      muteEffectsSound: false,
      phoneWindow: true,
      rateOverrides: {},
    },
  };
}

/** Lets pending storage reads resolve. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

/**
 * Storage whose stored data and change events a test controls separately, so
 * a test can change `state` and then report the change under another area.
 */
class ManualStorage implements StorageArea {
  private readonly data = new Map<string, unknown>();
  private readonly listeners: StorageChangeListener[] = [];
  reads = 0;

  async get(key: string): Promise<unknown> {
    this.reads += 1;
    return structuredClone(this.data.get(key));
  }

  async set(key: string, value: unknown): Promise<void> {
    this.data.set(key, structuredClone(value));
  }

  onChanged(listener: StorageChangeListener): void {
    this.listeners.push(listener);
  }

  emit(area: string, changes: Record<string, StorageChange>): void {
    for (const listener of this.listeners) listener(area, changes);
  }
}

interface Collected {
  readonly readings: SignalReading[];
  readonly unsubscribe: () => void;
}

function collect(source: ReadingSource): Collected {
  const readings: SignalReading[] = [];
  const unsubscribe = source.subscribe((reading) => readings.push(reading));
  return { readings, unsubscribe };
}

describe('startReadingSource', () => {
  let platform: FakePlatform;
  let page: FakePage;
  const untracked = (): Classification => UNTRACKED;

  beforeEach(() => {
    vi.useFakeTimers();
    platform = fakePlatform({ nowMs: T0 });
    page = new FakePage();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('gives the fresh reading before the first read, then the stored state', async () => {
    await platform.storage.set('state', stateWithSignal(50, true));
    const source = startReadingSource(platform, page, untracked);
    expect(source.current()).toEqual(buildReading(freshState(T0), T0));

    await flush();
    expect(source.current()).toEqual({ signal: 50, stage: 2, stageProgress: 0.5 });
    expect(source.settings()).toEqual({ calmEffects: true, muteEffectsSound: false });
    source.stop();
  });

  it('re-reads on a local state change and ignores other keys and areas', async () => {
    const storage = new ManualStorage();
    await storage.set('state', stateWithSignal(50));
    const custom: Platform = { ...platform, storage };
    const source = startReadingSource(custom, page, untracked);
    await flush();
    expect(source.current().signal).toBe(50);
    expect(storage.reads).toBe(1);

    await storage.set('state', stateWithSignal(20));
    storage.emit('sync', { state: { newValue: stateWithSignal(20) } });
    storage.emit('local', { other: { newValue: 1 } });
    await flush();
    expect(source.current().signal).toBe(50);
    expect(storage.reads).toBe(1);

    storage.emit('local', { state: { newValue: stateWithSignal(20) } });
    await flush();
    expect(source.current().signal).toBe(20);
    expect(storage.reads).toBe(2);
    source.stop();
  });

  it('notifies every 250 ms while visible and not at all while hidden', async () => {
    await platform.storage.set('state', stateWithSignal(50));
    const source = startReadingSource(platform, page, untracked);
    await flush();
    const { readings } = collect(source);

    vi.advanceTimersByTime(4 * READING_INTERVAL_MS);
    expect(readings).toHaveLength(4);

    platform.clock.advance(60_000);
    vi.advanceTimersByTime(READING_INTERVAL_MS);
    expect(readings.at(-1)?.signal).toBeCloseTo(51, 10);

    page.setVisible(false);
    expect(page.activeIntervals).toBe(0);
    vi.advanceTimersByTime(10 * READING_INTERVAL_MS);
    expect(readings).toHaveLength(5);
    source.stop();
  });

  it('recomputes once on becoming visible, then resumes the timer', async () => {
    page = new FakePage('https://www.youtube.com/', false);
    await platform.storage.set('state', stateWithSignal(50));
    const source = startReadingSource(platform, page, untracked);
    await flush();
    const { readings } = collect(source);
    expect(page.activeIntervals).toBe(0);

    platform.clock.advance(60_000);
    vi.advanceTimersByTime(10 * READING_INTERVAL_MS);
    expect(readings).toHaveLength(0);

    page.setVisible(true);
    expect(readings).toHaveLength(1);
    expect(readings[0]?.signal).toBeCloseTo(51, 10);
    expect(source.current()).toBe(readings[0]);

    vi.advanceTimersByTime(READING_INTERVAL_MS);
    expect(readings).toHaveLength(2);
    source.stop();
  });

  it('ends notifications on unsubscribe and on stop', async () => {
    const source = startReadingSource(platform, page, untracked);
    await flush();
    const first = collect(source);
    const second = collect(source);

    vi.advanceTimersByTime(READING_INTERVAL_MS);
    first.unsubscribe();
    first.unsubscribe();
    vi.advanceTimersByTime(READING_INTERVAL_MS);
    expect(first.readings).toHaveLength(1);
    expect(second.readings).toHaveLength(2);

    source.stop();
    expect(page.activeIntervals).toBe(0);
    expect(page.listenerCount).toBe(0);
    await platform.storage.set('state', stateWithSignal(10));
    await flush();
    page.setVisible(false);
    page.setVisible(true);
    vi.advanceTimersByTime(10 * READING_INTERVAL_MS);
    expect(second.readings).toHaveLength(2);
    expect(source.current().signal).toBe(100);
  });

  it.each([
    ['missing', undefined],
    ['a string', 'junk'],
    ['an array', [1, 2, 3]],
    ['a wrong-typed signal', { signal: 'low', settings: 7 }],
  ])('gives the fresh-state reading for a %s stored value', async (_label, value) => {
    if (value !== undefined) await platform.storage.set('state', value);
    const source = startReadingSource(platform, page, untracked);
    await flush();
    expect(source.current()).toEqual(buildReading(freshState(T0), T0));
    expect(source.settings()).toEqual({ calmEffects: false, muteEffectsSound: false });
    source.stop();
  });

  it('keeps the fresh reading after a failed read and reads again on a change', async () => {
    platform.storage.failNextRead();
    const source = startReadingSource(platform, page, untracked);
    await flush();
    expect(source.current().signal).toBe(100);

    await platform.storage.set('state', stateWithSignal(30));
    await flush();
    expect(source.current().signal).toBe(30);
    source.stop();
  });

  it('returns the current Classification from the getter each time', () => {
    let current: Classification = UNTRACKED;
    const source = startReadingSource(platform, page, () => current);
    expect(source.classification()).toBe(UNTRACKED);
    current = classify('https://www.youtube.com/shorts/abc');
    expect(source.classification()).toBe(current);
    source.stop();
  });
});
