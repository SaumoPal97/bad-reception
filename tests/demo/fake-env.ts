import type { RenderEnv } from '../../src/content/shared/renderer-types';

/** A RenderEnv the test drives by hand: frames, visibility and the viewport. */
export interface FakeEnv {
  readonly env: RenderEnv;
  /** Frame callbacks waiting to run. */
  pendingCount(): number;
  /** Visibility listeners added and not removed. */
  listenerCount(): number;
  /** Runs every pending frame callback with one timestamp, as one animation frame does. */
  runFrame(nowMs: number): void;
  /** Sets visibility and tells every listener, as a `visibilitychange` event does. */
  setVisible(value: boolean): void;
}

/**
 * Builds a fake RenderEnv, modelled on `fakeEnv` in tests/content/shared/dom.test.ts:
 * `requestFrame` queues the callback, `runFrame` runs everything queued so far with one
 * timestamp, and `setVisible` flips visibility and notifies the listeners.
 */
export function fakeEnv(): FakeEnv {
  let visible = true;
  let nextId = 1;
  const pending = new Map<number, (nowMs: number) => void>();
  const visibilityListeners = new Set<() => void>();
  const env: RenderEnv = {
    requestFrame(cb) {
      const id = nextId;
      nextId += 1;
      pending.set(id, cb);
      return id;
    },
    cancelFrame(id) {
      pending.delete(id);
    },
    isVisible: () => visible,
    onVisibilityChange(listener) {
      visibilityListeners.add(listener);
      return () => {
        visibilityListeners.delete(listener);
      };
    },
    viewport: () => ({ left: 0, top: 0, width: 1280, height: 720 }),
  };
  return {
    env,
    pendingCount: () => pending.size,
    listenerCount: () => visibilityListeners.size,
    runFrame(nowMs) {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const cb of callbacks) cb(nowMs);
    },
    setVisible(value) {
      visible = value;
      for (const listener of [...visibilityListeners]) listener();
    },
  };
}
