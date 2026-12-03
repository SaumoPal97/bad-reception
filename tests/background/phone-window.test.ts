import { describe, expect, it } from 'vitest';
import { validateMessage, validatePhoneWindowRequest } from '../../src/background/messages';
import {
  PHONE_WINDOW_MAX_HEIGHT,
  PHONE_WINDOW_MIN_HEIGHT,
  PHONE_WINDOW_WIDTH,
  phoneWindowHeight,
  planPhoneWindow,
} from '../../src/background/phone-window';
import { STATE_KEY, startWorker } from '../../src/background/worker';
import { fakePlatform, type FakePlatform, type Sender } from '../../src/platform';

const ASK = { type: 'phone-window', availHeight: 860 };

/** The active top document of tab 4 in window 1, on the given page. */
function top(url = 'https://www.instagram.com/', windowId = 1): Sender {
  return { id: 'ext', tab: { id: 4, windowId }, frameId: 0, url };
}

describe('phoneWindowHeight', () => {
  it('rounds the reported height and limits it to 600..900', () => {
    expect(phoneWindowHeight(860)).toBe(860);
    expect(phoneWindowHeight(759.6)).toBe(760);
    expect(phoneWindowHeight(400)).toBe(PHONE_WINDOW_MIN_HEIGHT);
    expect(phoneWindowHeight(1400)).toBe(PHONE_WINDOW_MAX_HEIGHT);
    expect(phoneWindowHeight(Number.NaN)).toBe(600);
    expect(phoneWindowHeight(Number.POSITIVE_INFINITY)).toBe(600);
  });
});

describe('planPhoneWindow', () => {
  const request = { tabId: 4, windowId: 1, availHeight: 860 };

  it('moves the tab out of a normal window into a 430 px popup', () => {
    expect(planPhoneWindow(request, { type: 'normal' })).toEqual({
      tabId: 4,
      type: 'popup',
      width: PHONE_WINDOW_WIDTH,
      height: 860,
      focused: true,
    });
    expect(PHONE_WINDOW_WIDTH).toBe(430);
  });

  it.each(['popup', 'app', 'panel', 'devtools', 'Normal', ''])('leaves a %s window alone', (type) => {
    expect(planPhoneWindow(request, { type })).toBeNull();
  });

  it('leaves a window that could not be read alone', () => {
    expect(planPhoneWindow(request, null)).toBeNull();
  });
});

describe('validatePhoneWindowRequest', () => {
  it('accepts the request from the active top document of an Instagram or X tab', () => {
    for (const url of [
      'https://www.instagram.com/',
      'https://instagram.com/reels/',
      'https://x.com/home',
      'https://mobile.twitter.com/someone',
    ]) {
      expect(validatePhoneWindowRequest(ASK, top(url))).toEqual({
        tabId: 4,
        windowId: 1,
        availHeight: 860,
      });
    }
    const active: Sender = { ...top(), documentLifecycle: 'active' };
    expect(validatePhoneWindowRequest(ASK, active)).not.toBeNull();
  });

  it('rejects other senders', () => {
    const rejected: Sender[] = [
      { id: 'ext' },
      { id: 'ext', url: 'https://www.instagram.com/' },
      { ...top(), frameId: 1 },
      { ...top(), documentLifecycle: 'pending_deletion' },
      { ...top(), documentLifecycle: 'cached' },
      { ...top(), documentLifecycle: 'prerender' },
      top('https://www.youtube.com/watch?v=x'),
      top('https://instagram.com.example.org/'),
      top('chrome-extension://abc/popup.html'),
      top('not a url'),
      { id: 'ext', tab: { id: 4 }, frameId: 0, url: 'https://x.com/' },
      top('https://x.com/', -1),
      top('https://x.com/', 1.5),
      { ...top(), tab: { id: -1, windowId: 1 } },
    ];
    for (const sender of rejected) {
      expect(validatePhoneWindowRequest(ASK, sender)).toBeNull();
    }
  });

  it('rejects malformed messages', () => {
    for (const message of [
      null,
      'phone-window',
      { type: 'phone-window' },
      { type: 'phone-window', availHeight: '860' },
      { type: 'phone-window', availHeight: Number.NaN },
      { type: 'phone-window', availHeight: 860, width: 430 },
      { type: 'Phone-Window', availHeight: 860 },
      [ASK],
    ]) {
      expect(validatePhoneWindowRequest(message, top())).toBeNull();
    }
  });

  it('runs no getter on the sender', () => {
    let calls = 0;
    const sender = {
      tab: { id: 4, windowId: 1 },
      frameId: 0,
      get url(): string {
        calls += 1;
        return 'https://www.instagram.com/';
      },
    };
    expect(validatePhoneWindowRequest(ASK, sender)).toBeNull();
    expect(calls).toBe(0);
  });

  it('is unknown to validateMessage', () => {
    expect(validateMessage(ASK, top(), 'ext')).toBeNull();
  });
});

/** Delivers a message to the worker and resolves with its response. */
function send(platform: FakePlatform, message: unknown, sender: Sender): Promise<unknown> {
  return platform.runtime.deliver(message, sender);
}

describe('the worker and the Phone_Window_Request', () => {
  it('moves a tab out of a normal window once and writes no storage', async () => {
    const platform = fakePlatform({ nowMs: 1_700_000_000_000 });
    platform.windows.setWindow(1, 'normal');
    platform.windows.setTab(4, 1);
    startWorker(platform);

    expect(await send(platform, ASK, top())).toEqual({ ok: true, moved: true });
    expect(platform.windows.created).toEqual([
      { tabId: 4, type: 'popup', width: 430, height: 860, focused: true },
    ]);
    // The page asks again from its new popup window: it is left alone.
    const moved = platform.windows.windowOfTab(4) ?? -1;
    expect(await send(platform, ASK, top('https://www.instagram.com/', moved))).toEqual({
      ok: true,
      moved: false,
    });
    expect(platform.windows.created).toHaveLength(1);
    expect(await platform.storage.get(STATE_KEY)).toBeUndefined();
    expect(platform.runtime.sent).toEqual([]);
  });

  it('leaves the tab where it is when the window is a popup, missing or unreadable', async () => {
    const platform = fakePlatform();
    platform.windows.setWindow(1, 'popup');
    platform.windows.setWindow(2, 'normal');
    startWorker(platform);

    expect(await send(platform, ASK, top('https://x.com/', 1))).toEqual({ ok: true, moved: false });
    expect(await send(platform, ASK, top('https://x.com/', 77))).toEqual({ ok: true, moved: false });
    platform.windows.failNextGet();
    expect(await send(platform, ASK, top('https://x.com/', 2))).toEqual({ ok: true, moved: false });
    platform.windows.failNextCreate();
    expect(await send(platform, ASK, top('https://x.com/', 2))).toEqual({ ok: true, moved: false });
    expect(platform.windows.created).toHaveLength(1);
    expect(await platform.storage.get(STATE_KEY)).toBeUndefined();
  });

  it('rejects a malformed request or a wrong sender with { ok: false } and no write', async () => {
    const platform = fakePlatform();
    platform.windows.setWindow(1, 'normal');
    startWorker(platform);

    expect(await send(platform, { type: 'phone-window' }, top())).toEqual({ ok: false });
    expect(await send(platform, ASK, { id: platform.runtime.id })).toEqual({ ok: false });
    expect(await send(platform, ASK, { ...top(), frameId: 2 })).toEqual({ ok: false });
    expect(platform.windows.created).toEqual([]);
    expect(await platform.storage.get(STATE_KEY)).toBeUndefined();
  });

  it('moves nothing without a windows adapter', async () => {
    const fakes = fakePlatform();
    const { windows: _unused, ...rest } = fakes;
    void _unused;
    startWorker(rest);
    expect(await fakes.runtime.deliver(ASK, top())).toEqual({ ok: true, moved: false });
  });
});
