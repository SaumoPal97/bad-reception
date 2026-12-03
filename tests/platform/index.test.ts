import { describe, expect, it } from 'vitest';
import { FAKE_EXTENSION_ID, FakeClock, fakePlatform } from '../../src/platform';

describe('FakeClock', () => {
  it('reads the time it was given and changes only when set or advanced', () => {
    const clock = new FakeClock(1000);
    expect(clock.now()).toBe(1000);
    expect(clock.now()).toBe(1000);

    clock.advance(250);
    expect(clock.now()).toBe(1250);

    clock.set(500);
    expect(clock.now()).toBe(500);

    clock.advance(-100);
    expect(clock.now()).toBe(400);
  });

  it('starts at 0 and passes NaN through unchanged', () => {
    const clock = new FakeClock();
    expect(clock.now()).toBe(0);
    clock.set(Number.NaN);
    expect(clock.now()).toBeNaN();
  });
});

describe('fakePlatform', () => {
  it('builds independent fakes with the default id and start time', async () => {
    const a = fakePlatform();
    const b = fakePlatform({ id: 'other-id', nowMs: 42 });

    await a.storage.set('state', { signal: 1 });

    expect(await b.storage.get('state')).toBeUndefined();
    expect(a.runtime.id).toBe(FAKE_EXTENSION_ID);
    expect(a.clock.now()).toBe(0);
    expect(b.runtime.id).toBe('other-id');
    expect(b.clock.now()).toBe(42);
  });
});
