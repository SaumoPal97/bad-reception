import { describe, expect, it } from 'vitest';
import { FakeStorage } from '../../src/platform/storage';
import type { StorageChange } from '../../src/platform/storage';

type ChangeCall = [string, Readonly<Record<string, StorageChange>>];

function recordChanges(storage: FakeStorage): ChangeCall[] {
  const calls: ChangeCall[] = [];
  storage.onChanged((area, changes) => {
    calls.push([area, changes]);
  });
  return calls;
}

describe('FakeStorage', () => {
  it('reads a missing key as undefined', async () => {
    const storage = new FakeStorage();
    expect(await storage.get('state')).toBeUndefined();
  });

  it('round-trips a value through set and get', async () => {
    const storage = new FakeStorage();
    const value = { signal: 42, tabs: { '7': { context: 'passive' } } };
    await storage.set('state', value);
    expect(await storage.get('state')).toEqual(value);
  });

  it('stores a clone, so later changes to the caller object do not leak in', async () => {
    const storage = new FakeStorage();
    const value = { signal: 42 };
    await storage.set('state', value);
    value.signal = 0;
    expect(await storage.get('state')).toEqual({ signal: 42 });
  });

  it('notifies onChanged with area local and the old and new value', async () => {
    const storage = new FakeStorage();
    const calls = recordChanges(storage);

    await storage.set('state', { signal: 100 });
    await storage.set('state', { signal: 90 });

    expect(calls).toHaveLength(2);
    const [first, second] = calls;
    expect(first?.[0]).toBe('local');
    const firstChange = first?.[1]['state'];
    expect(firstChange).toEqual({ newValue: { signal: 100 } });
    expect(firstChange !== undefined && 'oldValue' in firstChange).toBe(false);
    expect(second?.[0]).toBe('local');
    expect(second?.[1]['state']).toEqual({
      oldValue: { signal: 100 },
      newValue: { signal: 90 },
    });
  });

  it('rejects one read after failNextRead, and the next read succeeds', async () => {
    const storage = new FakeStorage();
    await storage.set('state', { signal: 55 });
    const error = new Error('read broke');
    storage.failNextRead(error);

    await expect(storage.get('state')).rejects.toBe(error);
    expect(await storage.get('state')).toEqual({ signal: 55 });
  });

  it('rejects one write after failNextWrite, storing nothing, then succeeds', async () => {
    const storage = new FakeStorage();
    const calls = recordChanges(storage);
    const error = new Error('write broke');
    storage.failNextWrite(error);

    await expect(storage.set('state', { signal: 10 })).rejects.toBe(error);
    expect(await storage.get('state')).toBeUndefined();
    expect(calls).toHaveLength(0);

    await storage.set('state', { signal: 20 });
    expect(await storage.get('state')).toEqual({ signal: 20 });
    expect(calls).toHaveLength(1);
  });
});
