import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freshState, repairState, type StoredState } from '../../src/engine';
import {
  fakePlatform,
  type Clock,
  type FakePlatform,
  type Platform,
  type StorageArea,
  type StorageChange,
  type StorageChangeListener,
} from '../../src/platform';
import {
  NO_ANSWER_TEXT,
  NUDGE_INTERVAL_MS,
  REFRESH_INTERVAL_MS,
  startController,
  type PageEnv,
} from '../../src/popup/controller';
import type { ApplyOptions, BoundPage, PageHandlers } from '../../src/popup/page';
import { buildView, type ViewModel } from '../../src/popup/view-model';

const T0 = 1_700_000_000_000;
const NUDGE = { type: 'get-state' };
const COMPLETED_TEXT = 'Last session completed and added up to 40 signal (the maximum is 100).';

function stateWith(overrides: Partial<StoredState>): StoredState {
  return { ...freshState(T0), ...overrides };
}

function signalState(signal: number): StoredState {
  return stateWith({ signal });
}

function demoState(signal: number): StoredState {
  return stateWith({ signal, settings: { ...freshState(T0).settings, demoMode: true } });
}

/** A message's `type`, or undefined. */
function typeOf(message: unknown): unknown {
  return typeof message === 'object' && message !== null && 'type' in message
    ? message.type
    : undefined;
}

/** Every sent message except the Nudges. */
function controlMessages(platform: FakePlatform): unknown[] {
  return platform.runtime.sent.filter((message) => typeOf(message) !== 'get-state');
}

/** Every sent `set-signal` message. */
function signalMessages(platform: FakePlatform): unknown[] {
  return platform.runtime.sent.filter((message) => typeOf(message) === 'set-signal');
}

/** The worker's success answer. */
function okAnswer(): unknown {
  return { ok: true, state: freshState(T0) };
}

/** A BoundPage that records every call, stamped with the fake clock. */
class SpyPage implements BoundPage {
  readonly applied: {
    readonly model: ViewModel;
    readonly options: ApplyOptions | undefined;
  }[] = [];
  readonly announced: { readonly text: string; readonly atMs: number }[] = [];
  readonly calm: boolean[] = [];
  readonly statuses: (string | null)[] = [];
  handlers: PageHandlers | null = null;
  throwOnApply = false;

  constructor(private readonly clock: Clock) {}

  apply(model: ViewModel, options?: ApplyOptions): void {
    if (this.throwOnApply) throw new Error('SpyPage: apply failed');
    this.applied.push({ model, options });
  }

  announce(text: string): void {
    this.announced.push({ text, atMs: this.clock.now() });
  }

  status(text: string | null): void {
    this.statuses.push(text);
  }

  on(handlers: PageHandlers): void {
    this.handlers = handlers;
  }

  setCalm(calm: boolean): void {
    this.calm.push(calm);
  }

  /** The last applied View_Model. */
  get last(): ViewModel {
    const entry = this.applied.at(-1);
    if (entry === undefined) throw new Error('SpyPage: nothing applied');
    return entry.model;
  }

  /** The registered handlers. */
  get bound(): PageHandlers {
    if (this.handlers === null) throw new Error('SpyPage: no handlers');
    return this.handlers;
  }

  /** The `keepSliderValue` flag of the last apply. */
  get lastKeep(): boolean | undefined {
    return this.applied.at(-1)?.options?.keepSliderValue;
  }
}

/** A PageEnv over the global (faked) timers, with a controllable reduced-motion match. */
class FakeEnv implements PageEnv {
  reduced = false;
  private readonly timers = new Map<number, () => void>();
  private nextHandle = 1;
  private readonly motionListeners = new Set<() => void>();

  constructor(readonly page: SpyPage) {}

  setInterval(cb: () => void, ms: number): number {
    const handle = this.nextHandle;
    this.nextHandle += 1;
    const id = setInterval(cb, ms);
    this.timers.set(handle, () => clearInterval(id));
    return handle;
  }

  clearInterval(handle: number): void {
    const cancel = this.timers.get(handle);
    if (cancel === undefined) return;
    cancel();
    this.timers.delete(handle);
  }

  prefersReducedMotion(): boolean {
    return this.reduced;
  }

  onReducedMotionChange(listener: () => void): () => void {
    const entry = (): void => listener();
    this.motionListeners.add(entry);
    return () => {
      this.motionListeners.delete(entry);
    };
  }

  /** Changes the match and, when `notify` is set, fires the change listeners. */
  setReduced(reduced: boolean, notify: boolean): void {
    this.reduced = reduced;
    if (notify) for (const listener of [...this.motionListeners]) listener();
  }

  get activeTimers(): number {
    return this.timers.size;
  }

  get motionListenerCount(): number {
    return this.motionListeners.size;
  }
}

/** Storage whose data and change events a test controls separately. */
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

/** Storage whose reads stay pending until the test resolves them, in any order. */
class DeferredStorage implements StorageArea {
  readonly pending: { resolve: (value: unknown) => void; reject: (error: unknown) => void }[] =
    [];
  private readonly listeners: StorageChangeListener[] = [];

  get(): Promise<unknown> {
    return new Promise<unknown>((resolve, reject) => {
      this.pending.push({ resolve, reject });
    });
  }

  async set(): Promise<void> {
    throw new Error('DeferredStorage: the popup must not write');
  }

  onChanged(listener: StorageChangeListener): void {
    this.listeners.push(listener);
  }

  emit(area: string, changes: Record<string, StorageChange>): void {
    for (const listener of this.listeners) listener(area, changes);
  }
}

/** Lets pending promise chains settle. */
async function flush(): Promise<void> {
  for (let i = 0; i < 10; i += 1) await Promise.resolve();
}

/** Moves the fake clock and the fake timers together, one Refresh_Interval at a time. */
async function elapse(platform: FakePlatform, ms: number): Promise<void> {
  let left = ms;
  while (left > 0) {
    const step = Math.min(REFRESH_INTERVAL_MS, left);
    platform.clock.advance(step);
    await vi.advanceTimersByTimeAsync(step);
    left -= step;
  }
}

describe('startController', () => {
  let platform: FakePlatform;
  let page: SpyPage;
  let env: FakeEnv;

  beforeEach(() => {
    vi.useFakeTimers();
    platform = fakePlatform({ nowMs: T0 });
    page = new SpyPage(platform.clock);
    env = new FakeEnv(page);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the not-loaded view until the first read resolves', async () => {
    await platform.storage.set('state', signalState(50));
    const controller = startController(platform, env);
    expect(page.applied).toHaveLength(1);
    expect(page.last).toEqual(buildView(undefined, T0));
    expect(page.last.controlsDisabled).toBe(true);
    expect(page.handlers).not.toBeNull();

    await flush();
    expect(page.last.loaded).toBe(true);
    expect(page.last.displayedSignal).toBe(50);
    expect(page.applied.slice(0, -1).every((entry) => !entry.model.loaded)).toBe(true);
    controller.stop();
  });

  it('sends one Nudge on start, then one per Nudge_Interval and no more', async () => {
    const controller = startController(platform, env);
    expect(platform.runtime.sent).toEqual([NUDGE]);

    await elapse(platform, NUDGE_INTERVAL_MS - 1);
    expect(platform.runtime.sent).toHaveLength(1);
    await elapse(platform, 1);
    expect(platform.runtime.sent).toHaveLength(2);

    // An unanswered Nudge is dropped and the next one still goes on schedule.
    platform.runtime.respondWith(() => new Promise<never>(() => undefined));
    await elapse(platform, 4 * NUDGE_INTERVAL_MS);
    expect(platform.runtime.sent).toEqual(Array.from({ length: 6 }, () => NUDGE));
    controller.stop();
  });

  it('rebuilds the view every Refresh_Interval from the clock', async () => {
    await platform.storage.set('state', signalState(50));
    const controller = startController(platform, env);
    await flush();
    const before = page.applied.length;

    await elapse(platform, 4 * REFRESH_INTERVAL_MS);
    expect(page.applied).toHaveLength(before + 4);

    // Away from tracked sites the signal refills by 1 per minute: 51.5 after 90 s.
    await elapse(platform, 90_000 - 4 * REFRESH_INTERVAL_MS);
    expect(page.last.displayedSignal).toBe(51);
    expect(page.applied.every((entry) => entry.options?.keepSliderValue === false)).toBe(true);
    controller.stop();
  });

  it('reads again on a local state change and ignores other keys and areas', async () => {
    const storage = new ManualStorage();
    await storage.set('state', signalState(50));
    const custom: Platform = { ...platform, storage };
    const controller = startController(custom, env);
    await flush();
    expect(storage.reads).toBe(1);
    expect(page.last.displayedSignal).toBe(50);

    await storage.set('state', signalState(20));
    storage.emit('sync', { state: { newValue: signalState(20) } });
    storage.emit('local', { other: { newValue: 1 } });
    await flush();
    expect(storage.reads).toBe(1);
    expect(page.last.displayedSignal).toBe(50);

    storage.emit('local', { state: { newValue: signalState(20) } });
    await flush();
    expect(storage.reads).toBe(2);
    expect(page.last.displayedSignal).toBe(20);
    controller.stop();
  });

  it('applies the later-issued of two overlapping reads when they resolve out of order', async () => {
    const storage = new DeferredStorage();
    const custom: Platform = { ...platform, storage };
    const controller = startController(custom, env);
    storage.emit('local', { state: { newValue: signalState(30) } });
    expect(storage.pending).toHaveLength(2);

    storage.pending[1]?.resolve(signalState(30));
    await flush();
    expect(page.last.displayedSignal).toBe(30);

    storage.pending[0]?.resolve(signalState(70));
    await flush();
    expect(page.last.displayedSignal).toBe(30);
    await elapse(platform, REFRESH_INTERVAL_MS);
    expect(page.last.displayedSignal).toBe(30);
    controller.stop();
  });

  it('retries a failed first read every Nudge_Interval and keeps the last state on failure', async () => {
    await platform.storage.set('state', signalState(40));
    platform.storage.failNextRead();
    const controller = startController(platform, env);
    await flush();
    expect(page.last.loaded).toBe(false);

    platform.storage.failNextRead();
    await elapse(platform, NUDGE_INTERVAL_MS);
    expect(page.last.loaded).toBe(false);

    await elapse(platform, NUDGE_INTERVAL_MS);
    expect(page.last.loaded).toBe(true);
    expect(page.last.displayedSignal).toBe(40);

    platform.storage.failNextRead();
    await platform.storage.set('state', signalState(10));
    await flush();
    await elapse(platform, REFRESH_INTERVAL_MS);
    expect(page.last.displayedSignal).toBe(40);
    controller.stop();
  });

  it('announces the first applied read, then at most once per 5000 ms', async () => {
    await platform.storage.set('state', signalState(50));
    const controller = startController(platform, env);
    expect(page.announced).toHaveLength(0);
    await flush();
    expect(page.announced).toEqual([{ text: 'Signal 50 of 100, Poor', atMs: T0 }]);

    await elapse(platform, 1000);
    await platform.storage.set('state', signalState(30));
    await flush();
    await elapse(platform, 3750);
    expect(page.announced).toHaveLength(1);
    await elapse(platform, 250);
    expect(page.announced[1]).toEqual({ text: 'Signal 30 of 100, Bad', atMs: T0 + 5000 });

    for (let i = 0; i < 10; i += 1) {
      await platform.storage.set('state', signalState(i % 2 === 0 ? 70 : 30));
      await flush();
      await elapse(platform, 1000);
    }
    await elapse(platform, 5000);
    for (let i = 1; i < page.announced.length; i += 1) {
      const gap = (page.announced[i]?.atMs ?? 0) - (page.announced[i - 1]?.atMs ?? 0);
      expect(gap).toBeGreaterThanOrEqual(5000);
    }
    expect(page.announced.at(-1)?.text).toBe('Signal 30 of 100, Bad');
    controller.stop();
  });

  it('shows the completed outcome within one Refresh_Interval of the Session_End', async () => {
    await platform.storage.set(
      'state',
      stateWith({ signal: 50, focus: { status: 'running', startedAtMs: T0, lengthMs: 25_000 } }),
    );
    const controller = startController(platform, env);
    await flush();
    expect(page.last.countdown).toBe('0:25 left');
    expect(page.last.focusAction).toBe('cancel');

    await elapse(platform, 24_750);
    expect(page.last.countdown).toBe('0:01 left');
    await elapse(platform, REFRESH_INTERVAL_MS);
    expect(page.last.countdown).toBeNull();
    expect(page.last.outcome).toBe(COMPLETED_TEXT);
    expect(page.last.focusAction).toBe('start');
    controller.stop();
  });

  it('follows the media query and the calmEffects setting within one Refresh_Interval', async () => {
    const controller = startController(platform, env);
    await flush();
    expect(page.calm).toEqual([false]);

    env.setReduced(true, false);
    await elapse(platform, REFRESH_INTERVAL_MS);
    expect(page.calm).toEqual([false, true]);

    env.setReduced(false, true);
    expect(page.calm).toEqual([false, true, false]);

    await platform.storage.set(
      'state',
      stateWith({ settings: { ...freshState(T0).settings, calmEffects: true } }),
    );
    await flush();
    expect(page.calm).toEqual([false, true, false, true]);

    await elapse(platform, 4 * REFRESH_INTERVAL_MS);
    expect(page.calm).toEqual([false, true, false, true]);
    controller.stop();
  });

  it('never writes to storage', async () => {
    await platform.storage.set('state', signalState(50));
    const set = vi.spyOn(platform.storage, 'set');
    const controller = startController(platform, env);
    await elapse(platform, 5 * NUDGE_INTERVAL_MS);
    controller.stop();
    expect(set).not.toHaveBeenCalled();
  });

  it.each([
    ['a string', 'junk'],
    ['an array', [1, 2, 3]],
    ['null', null],
    ['a wrong-typed record', { signal: 'low', settings: 7, focus: { status: 'running' } }],
  ])('stays calm with %s stored, failing reads and rejecting Nudges', async (_label, value) => {
    await platform.storage.set('state', value);
    platform.storage.failNextRead();
    platform.runtime.rejectSendMessage(new Error('no worker'));
    const controller = startController(platform, env);
    await elapse(platform, 3 * NUDGE_INTERVAL_MS);
    // The first read fails; the retry one Nudge_Interval later is repaired at that time.
    const repaired = repairState(value, T0 + NUDGE_INTERVAL_MS);
    expect(page.last).toEqual(buildView(repaired, platform.clock.now()));
    expect(page.statuses).toEqual([]);
    controller.stop();
  });

  it('raises nothing when every adapter and the page throw synchronously', async () => {
    const throwing: StorageArea = {
      get(): Promise<unknown> {
        throw new Error('get');
      },
      set(): Promise<void> {
        throw new Error('set');
      },
      onChanged(): void {
        throw new Error('onChanged');
      },
    };
    vi.spyOn(platform.runtime, 'sendMessage').mockImplementation(() => {
      throw new Error('send');
    });
    const brokenEnv: PageEnv = {
      setInterval: (cb, ms) => env.setInterval(cb, ms),
      clearInterval: (handle) => env.clearInterval(handle),
      prefersReducedMotion: () => {
        throw new Error('matchMedia');
      },
      onReducedMotionChange: () => {
        throw new Error('addEventListener');
      },
      page,
    };
    page.throwOnApply = true;
    const custom: Platform = { ...platform, storage: throwing };
    // A throw from startController fails this test on its own.
    const controller = startController(custom, brokenEnv);
    await elapse(platform, 3 * NUDGE_INTERVAL_MS);
    expect(page.applied).toHaveLength(0);
    expect(page.calm).toEqual([false]);
    expect(() => controller.stop()).not.toThrow();
    expect(env.activeTimers).toBe(0);
  });

  it('stops every timer and listener, and ignores later changes', async () => {
    await platform.storage.set('state', signalState(50));
    const controller = startController(platform, env);
    await flush();
    expect(env.activeTimers).toBe(2);
    expect(env.motionListenerCount).toBe(1);

    controller.stop();
    controller.stop();
    expect(env.activeTimers).toBe(0);
    expect(env.motionListenerCount).toBe(0);

    const applied = page.applied.length;
    const sent = platform.runtime.sent.length;
    await platform.storage.set('state', signalState(10));
    await flush();
    await elapse(platform, 3 * NUDGE_INTERVAL_MS);
    expect(page.applied).toHaveLength(applied);
    expect(platform.runtime.sent).toHaveLength(sent);
  });

  it('sends start-focus, then cancel-focus after a read with a running session', async () => {
    platform.runtime.respondWith(okAnswer);
    await platform.storage.set('state', signalState(50));
    const controller = startController(platform, env);
    // Not loaded yet: the controls are disabled and send nothing.
    page.bound.onFocusControl();
    expect(controlMessages(platform)).toEqual([]);

    await flush();
    page.bound.onFocusControl();
    expect(controlMessages(platform)).toEqual([{ type: 'start-focus' }]);

    await platform.storage.set(
      'state',
      stateWith({
        signal: 50,
        focus: { status: 'running', startedAtMs: T0, lengthMs: 25 * 60_000 },
      }),
    );
    await flush();
    expect(page.last.focusAction).toBe('cancel');
    page.bound.onFocusControl();
    expect(controlMessages(platform)).toEqual([
      { type: 'start-focus' },
      { type: 'cancel-focus' },
    ]);
    controller.stop();
  });

  it('sends only the toggled setting', async () => {
    platform.runtime.respondWith(okAnswer);
    await platform.storage.set('state', signalState(50));
    const controller = startController(platform, env);
    await flush();
    page.bound.onToggle('muteEffectsSound', true);
    expect(controlMessages(platform)).toEqual([
      { type: 'update-settings', settings: { muteEffectsSound: true } },
    ]);
    controller.stop();
  });

  it('shows the stored value of a toggled switch after the next read', async () => {
    // The change is never answered, as when the worker rejects it and writes nothing.
    platform.runtime.respondWith((message) =>
      typeOf(message) === 'update-settings' ? new Promise<never>(() => undefined) : undefined,
    );
    await platform.storage.set('state', signalState(50));
    const controller = startController(platform, env);
    await flush();
    expect(page.last.settings.muteEffectsSound).toBe(false);

    page.bound.onToggle('muteEffectsSound', true);
    await elapse(platform, REFRESH_INTERVAL_MS);
    expect(page.last.settings.muteEffectsSound).toBe(true);

    await platform.storage.set('state', signalState(50));
    await flush();
    expect(page.last.settings.muteEffectsSound).toBe(false);
    await elapse(platform, REFRESH_INTERVAL_MS);
    expect(page.last.settings.muteEffectsSound).toBe(false);
    controller.stop();
  });

  it('throttles slider sends to one per 100 ms and sends the final value on change', async () => {
    platform.runtime.respondWith(okAnswer);
    await platform.storage.set('state', demoState(50));
    const controller = startController(platform, env);
    await flush();
    expect(page.last.demoSliderValue).not.toBeNull();

    for (let i = 0; i < 30; i += 1) {
      page.bound.onSliderInput(50 - i);
      platform.clock.advance(10);
      await vi.advanceTimersByTimeAsync(10);
    }
    await elapse(platform, 200);
    const moves = signalMessages(platform);
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.length).toBeLessThanOrEqual(4);
    expect(moves[0]).toEqual({ type: 'set-signal', signal: 50 });
    expect(moves.at(-1)).toEqual({ type: 'set-signal', signal: 21 });

    page.bound.onSliderChange(21);
    expect(signalMessages(platform)).toEqual([...moves, { type: 'set-signal', signal: 21 }]);
    controller.stop();
  });

  it('leaves the slider alone while in use and moves it once released', async () => {
    platform.runtime.respondWith(okAnswer);
    await platform.storage.set('state', demoState(50));
    const controller = startController(platform, env);
    await flush();
    expect(page.lastKeep).toBe(false);

    page.bound.onSliderFocus?.(true);
    page.bound.onSliderInput(30);
    const from = page.applied.length;
    await elapse(platform, 750);
    expect(page.applied.slice(from).map((entry) => entry.options?.keepSliderValue)).toEqual([
      true,
      true,
      true,
    ]);
    // Still focused, but 1000 ms since the last input.
    await elapse(platform, 250);
    expect(page.lastKeep).toBe(false);

    // Losing focus releases it at once.
    page.bound.onSliderInput(30);
    await elapse(platform, REFRESH_INTERVAL_MS);
    expect(page.lastKeep).toBe(true);
    page.bound.onSliderFocus?.(false);
    await elapse(platform, REFRESH_INTERVAL_MS);
    expect(page.lastKeep).toBe(false);

    // A pressed pointer holds it however long ago the last input was.
    page.bound.onSliderPointer?.(true);
    await elapse(platform, 2000);
    expect(page.lastKeep).toBe(true);
    page.bound.onSliderPointer?.(false);
    await elapse(platform, REFRESH_INTERVAL_MS);
    expect(page.lastKeep).toBe(false);
    controller.stop();
  });

  it('sets the Status_Line on a bad answer and clears it on { ok: true, state }', async () => {
    platform.runtime.respondWith(() => ({ ok: false }));
    await platform.storage.set('state', signalState(50));
    const controller = startController(platform, env);
    await flush();
    expect(page.statuses).toEqual([]);

    page.bound.onFocusControl();
    await flush();
    expect(page.statuses).toEqual([NO_ANSWER_TEXT]);

    platform.runtime.respondWith(() => undefined);
    page.bound.onFocusControl();
    await flush();
    expect(page.statuses).toEqual([NO_ANSWER_TEXT]);

    platform.runtime.respondWith(okAnswer);
    page.bound.onFocusControl();
    await flush();
    expect(page.statuses).toEqual([NO_ANSWER_TEXT, null]);
    controller.stop();
  });

  it('never sets the Status_Line for a rejected Nudge', async () => {
    platform.runtime.rejectSendMessage(new Error('no worker'));
    await platform.storage.set('state', signalState(50));
    const controller = startController(platform, env);
    await elapse(platform, 3 * NUDGE_INTERVAL_MS);
    expect(platform.runtime.sent).toHaveLength(4);
    expect(page.statuses).toEqual([]);

    // The same rejection on a control message does set it.
    page.bound.onFocusControl();
    await flush();
    expect(page.statuses).toEqual([NO_ANSWER_TEXT]);
    controller.stop();
  });
});
