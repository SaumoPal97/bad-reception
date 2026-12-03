import { describe, expect, it } from 'vitest';
import {
  createDisposer,
  createErrorGuard,
  listen,
  startFrameLoop,
} from '../../../src/content/shared/dom';
import type { RenderEnv } from '../../../src/content/shared/renderer-types';

/** A RenderEnv whose frames and visibility the test drives by hand. */
function fakeEnv() {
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
    viewport: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  };
  return {
    env,
    pendingCount: () => pending.size,
    listenerCount: () => visibilityListeners.size,
    runFrame(nowMs: number) {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const cb of callbacks) cb(nowMs);
    },
    setVisible(value: boolean) {
      visible = value;
      for (const listener of [...visibilityListeners]) listener();
    },
  };
}

function noop(): void {
  // Nothing to do.
}

describe('startFrameLoop', () => {
  it('requests one frame at a time and runs the step once per frame', () => {
    const fake = fakeEnv();
    const times: number[] = [];
    const loop = startFrameLoop(
      fake.env,
      (t) => {
        times.push(t);
        return true;
      },
      createErrorGuard(noop),
    );
    loop.wake();
    loop.wake();
    expect(fake.pendingCount()).toBe(1);
    fake.runFrame(16);
    fake.runFrame(32);
    expect(times).toEqual([16, 32]);
    expect(fake.pendingCount()).toBe(1);
  });

  it('stops at idle and restarts on wake', () => {
    const fake = fakeEnv();
    let idle = true;
    const loop = startFrameLoop(fake.env, () => !idle, createErrorGuard(noop));
    fake.runFrame(16);
    expect(fake.pendingCount()).toBe(0);
    idle = false;
    loop.wake();
    expect(fake.pendingCount()).toBe(1);
  });

  it('requests nothing while hidden and resumes on becoming visible', () => {
    const fake = fakeEnv();
    let steps = 0;
    const loop = startFrameLoop(
      fake.env,
      () => {
        steps += 1;
        return true;
      },
      createErrorGuard(noop),
    );
    fake.setVisible(false);
    expect(fake.pendingCount()).toBe(0);
    loop.wake();
    expect(fake.pendingCount()).toBe(0);
    fake.setVisible(true);
    expect(fake.pendingCount()).toBe(1);
    fake.runFrame(16);
    expect(steps).toBe(1);
  });

  it('stop cancels the frame and removes the visibility listener, idempotently', () => {
    const fake = fakeEnv();
    const loop = startFrameLoop(fake.env, () => true, createErrorGuard(noop));
    expect(fake.listenerCount()).toBe(1);
    loop.stop();
    loop.stop();
    loop.wake();
    expect(fake.pendingCount()).toBe(0);
    expect(fake.listenerCount()).toBe(0);
  });

  it('a throwing step destroys once, reports once and requests no more frames', () => {
    const fake = fakeEnv();
    let destroyed = 0;
    let reported = 0;
    let loop: { stop(): void } | null = null;
    const guard = createErrorGuard(
      () => {
        destroyed += 1;
        loop?.stop();
      },
      () => {
        reported += 1;
      },
    );
    loop = startFrameLoop(
      fake.env,
      () => {
        throw new Error('boom');
      },
      guard,
    );
    expect(() => fake.runFrame(16)).not.toThrow();
    expect(destroyed).toBe(1);
    expect(reported).toBe(1);
    expect(guard.failed()).toBe(true);
    expect(fake.pendingCount()).toBe(0);
  });
});

describe('createErrorGuard', () => {
  it('swallows throws from destroy and onError and ignores later calls', () => {
    let reported = 0;
    let ran = 0;
    const guard = createErrorGuard(
      () => {
        throw new Error('destroy failed');
      },
      () => {
        reported += 1;
        throw new Error('report failed');
      },
    );
    const wrapped = guard.wrap((n: number) => {
      ran += n;
      throw new Error('handler failed');
    });
    expect(() => wrapped(1)).not.toThrow();
    expect(() => wrapped(1)).not.toThrow();
    guard.run(() => {
      ran += 10;
    });
    expect(ran).toBe(1);
    expect(reported).toBe(1);
  });
});

describe('createDisposer', () => {
  it('runs clean-ups once, newest first, and late ones at once', () => {
    const order: string[] = [];
    const disposer = createDisposer();
    disposer.add(() => order.push('a'));
    disposer.add(() => {
      throw new Error('ignored');
    });
    disposer.add(() => order.push('c'));
    disposer.dispose();
    disposer.dispose();
    disposer.add(() => order.push('late'));
    expect(order).toEqual(['c', 'a', 'late']);
  });
});

describe('listen', () => {
  it('guards the handler and removes exactly once', () => {
    const target = new EventTarget();
    let calls = 0;
    let destroyed = 0;
    const guard = createErrorGuard(() => {
      destroyed += 1;
    });
    const remove = listen(
      target,
      'ping',
      () => {
        calls += 1;
      },
      guard,
    );
    target.dispatchEvent(new Event('ping'));
    expect(calls).toBe(1);
    remove();
    remove();
    target.dispatchEvent(new Event('ping'));
    expect(calls).toBe(1);

    listen(
      target,
      'boom',
      () => {
        throw new Error('boom');
      },
      guard,
    );
    expect(() => target.dispatchEvent(new Event('boom'))).not.toThrow();
    expect(destroyed).toBe(1);
  });
});
