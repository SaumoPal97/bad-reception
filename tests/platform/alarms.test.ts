import { describe, expect, it } from 'vitest';
import { FakeAlarms } from '../../src/platform/alarms';

describe('FakeAlarms', () => {
  it('creates an alarm that get finds and records its info', async () => {
    const alarms = new FakeAlarms();
    await alarms.create('tick', { periodInMinutes: 0.5 });

    expect(await alarms.get('tick')).toEqual({ name: 'tick' });
    expect(alarms.info('tick')).toEqual({ periodInMinutes: 0.5 });
    expect(alarms.names()).toEqual(['tick']);
  });

  it('gives null for an alarm that does not exist', async () => {
    const alarms = new FakeAlarms();
    expect(await alarms.get('tick')).toBeNull();
    expect(alarms.info('tick')).toBeUndefined();
  });

  it('replaces an alarm created again with the same name', async () => {
    const alarms = new FakeAlarms();
    await alarms.create('focus-end', { when: 1000 });
    await alarms.create('focus-end', { when: 2000 });

    expect(alarms.info('focus-end')).toEqual({ when: 2000 });
    expect(alarms.names()).toEqual(['focus-end']);
  });

  it('clears an alarm', async () => {
    const alarms = new FakeAlarms();
    await alarms.create('tick', { periodInMinutes: 0.5 });
    await alarms.clear('tick');

    expect(await alarms.get('tick')).toBeNull();
    expect(alarms.names()).toEqual([]);
  });

  it('fires by name, reaching every onAlarm listener in registration order', async () => {
    const alarms = new FakeAlarms();
    const heard: string[] = [];
    alarms.onAlarm((name) => heard.push(`a:${name}`));
    alarms.onAlarm((name) => heard.push(`b:${name}`));
    await alarms.create('tick', { periodInMinutes: 0.5 });

    alarms.fire('tick');

    expect(heard).toEqual(['a:tick', 'b:tick']);
  });

  it('keeps a periodic alarm after it fires and removes a one-shot alarm', async () => {
    const alarms = new FakeAlarms();
    await alarms.create('tick', { periodInMinutes: 0.5 });
    await alarms.create('focus-end', { when: 1000 });

    alarms.fire('tick');
    alarms.fire('focus-end');

    expect(await alarms.get('tick')).toEqual({ name: 'tick' });
    expect(await alarms.get('focus-end')).toBeNull();
  });

  it('passes a name that was never created to the listeners', () => {
    const alarms = new FakeAlarms();
    const heard: string[] = [];
    alarms.onAlarm((name) => heard.push(name));

    alarms.fire('unknown');

    expect(heard).toEqual(['unknown']);
  });
});
