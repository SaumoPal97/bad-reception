import { describe, expect, it } from 'vitest';
import { BADGE_COLOURS, badgeFor } from '../../src/background/badge';
import { startWorker, STATE_KEY } from '../../src/background/worker';
import { freshState, type StoredState } from '../../src/engine';
import { relativeLuminance, rgbFromHex, isSaturatedRed } from '../../src/content/shared/colour';
import { fakePlatform, FAKE_EXTENSION_ID } from '../../src/platform';

const T0 = 1_700_000_000_000;

function at(signal: number): StoredState {
  return { ...freshState(T0), signal };
}

/** Lets the worker's queue run to the end: every pending microtask runs before a timer. */
async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

const PAGE_SENDER = { id: FAKE_EXTENSION_ID };

describe('badgeFor', () => {
  it('shows the popup number, the stage colour and the title', () => {
    expect(badgeFor(at(100))).toEqual({
      text: '100',
      colour: BADGE_COLOURS[0],
      title: 'Bad Reception: signal 100 of 100, Clear',
    });
    expect(badgeFor(at(42.9))).toEqual({
      text: '42',
      colour: BADGE_COLOURS[2],
      title: 'Bad Reception: signal 42 of 100, Poor',
    });
    expect(badgeFor(at(30)).colour).toBe(BADGE_COLOURS[3]);
    expect(badgeFor(at(19.99)).text).toBe('19');
    expect(badgeFor(at(19.99)).colour).toBe(BADGE_COLOURS[4]);
    expect(badgeFor(at(0.4)).text).toBe('1');
    expect(badgeFor(at(0.4)).title).toBe('Bad Reception: signal 1 of 100, Failing');
    expect(badgeFor(at(0))).toEqual({
      text: 'OFF',
      colour: BADGE_COLOURS[5],
      title: 'Bad Reception: signal 0 of 100, Off-air',
    });
  });

  it('uses green for stages 0 to 2, amber for 3 and 4 and a red-brown for 5', () => {
    expect(new Set([BADGE_COLOURS[0], BADGE_COLOURS[1], BADGE_COLOURS[2]]).size).toBe(1);
    expect(BADGE_COLOURS[3]).toBe(BADGE_COLOURS[4]);
    expect(new Set([BADGE_COLOURS[0], BADGE_COLOURS[3], BADGE_COLOURS[5]]).size).toBe(3);
  });

  it('has no saturated red and keeps white badge text legible', () => {
    for (const hex of Object.values(BADGE_COLOURS)) {
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
      const colour = rgbFromHex(hex);
      expect(isSaturatedRed(colour), hex).toBe(false);
      const ratio = 1.05 / (relativeLuminance(colour) + 0.05);
      expect(ratio, hex).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('service worker toolbar badge', () => {
  it('draws the badge on install and after every accepted message', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    startWorker(platform);
    platform.runtime.fireInstalled();
    await flush();
    expect(platform.action.text).toBe('100');
    expect(platform.action.title).toBe('Bad Reception: signal 100 of 100, Clear');

    await platform.storage.set(STATE_KEY, {
      ...at(42.5),
      settings: { ...at(42.5).settings, demoMode: true },
    });
    await platform.runtime.deliver({ type: 'set-signal', signal: 0 }, PAGE_SENDER);
    expect(platform.action.text).toBe('OFF');
    expect(platform.action.colour).toBe(BADGE_COLOURS[5]);
    expect(platform.action.title).toBe('Bad Reception: signal 0 of 100, Off-air');
  });

  it('refreshes the badge on the tick alarm', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    await platform.storage.set(STATE_KEY, at(42.5));
    startWorker(platform);
    platform.alarms.fire('tick');
    await flush();
    expect(platform.action.text).toBe('42');
    expect(platform.action.colour).toBe(BADGE_COLOURS[2]);
  });

  it('draws nothing for a rejected message or a failed write', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    await platform.storage.set(STATE_KEY, at(50));
    startWorker(platform);
    await platform.runtime.deliver({ type: 'nonsense' }, PAGE_SENDER);
    expect(platform.action.calls).toEqual([]);
    platform.storage.failNextWrite();
    await platform.runtime.deliver({ type: 'get-state' }, PAGE_SENDER);
    expect(platform.action.calls).toEqual([]);
  });

  it('swallows action errors and still answers and writes', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    await platform.storage.set(STATE_KEY, at(50));
    startWorker(platform);
    platform.action.failNext(3);
    const response = await platform.runtime.deliver({ type: 'get-state' }, PAGE_SENDER);
    expect(response).toMatchObject({ ok: true });
    const next = await platform.runtime.deliver({ type: 'get-state' }, PAGE_SENDER);
    expect(next).toMatchObject({ ok: true });
    expect(platform.action.text).toBe('50');
  });

  it('runs without an action adapter', async () => {
    const { action: _unused, ...rest } = fakePlatform({ nowMs: T0 });
    void _unused;
    await rest.storage.set(STATE_KEY, at(50));
    startWorker(rest);
    const response = await rest.runtime.deliver({ type: 'get-state' }, PAGE_SENDER);
    expect(response).toMatchObject({ ok: true });
  });
});
