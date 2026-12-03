import { describe, expect, it } from 'vitest';
import {
  PHONE_WINDOW_ASK_ABOVE,
  askForPhoneWindow,
  shouldAskForPhoneWindow,
  type WindowFacts,
} from '../../../src/content/shared/phone-window';
import { HANDSET_SLIM_MAX_WIDTH } from '../../../src/content/shared/frame-layout';
import { freshState } from '../../../src/engine';
import { fakePlatform } from '../../../src/platform';

const T0 = 1_700_000_000_000;

function facts(innerWidth: number, availHeight = 860, topFrame = true): WindowFacts {
  return { innerWidth: () => innerWidth, topFrame: () => topFrame, availHeight: () => availHeight };
}

describe('shouldAskForPhoneWindow', () => {
  it('asks from a phone-mode top frame wider than 600 px with the setting on', () => {
    const ask = { mode: 'phone', innerWidth: 1512, topFrame: true, phoneWindow: true } as const;
    expect(shouldAskForPhoneWindow(ask)).toBe(true);
    expect(shouldAskForPhoneWindow({ ...ask, innerWidth: 601 })).toBe(true);
    expect(shouldAskForPhoneWindow({ ...ask, innerWidth: 600 })).toBe(false);
    expect(shouldAskForPhoneWindow({ ...ask, innerWidth: 430 })).toBe(false);
    expect(shouldAskForPhoneWindow({ ...ask, innerWidth: Number.NaN })).toBe(false);
    expect(shouldAskForPhoneWindow({ ...ask, mode: 'tv' })).toBe(false);
    expect(shouldAskForPhoneWindow({ ...ask, topFrame: false })).toBe(false);
    expect(shouldAskForPhoneWindow({ ...ask, phoneWindow: false })).toBe(false);
  });

  it('uses the Slim_Handset width as its limit', () => {
    expect(PHONE_WINDOW_ASK_ABOVE).toBe(HANDSET_SLIM_MAX_WIDTH);
    expect(PHONE_WINDOW_ASK_ABOVE).toBe(600);
  });
});

describe('askForPhoneWindow', () => {
  it('sends one request with the available height when nothing is stored', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    expect(await askForPhoneWindow(platform, 'phone', facts(1512, 860))).toBe(true);
    expect(platform.runtime.sent).toEqual([{ type: 'phone-window', availHeight: 860 }]);
  });

  it('sends nothing with the setting off, in a narrow window, a sub-frame or tv mode', async () => {
    const off = fakePlatform({ nowMs: T0 });
    const state = freshState(T0);
    await off.storage.set('state', { ...state, settings: { ...state.settings, phoneWindow: false } });
    expect(await askForPhoneWindow(off, 'phone', facts(1512))).toBe(false);
    expect(off.runtime.sent).toEqual([]);

    const others = fakePlatform({ nowMs: T0 });
    expect(await askForPhoneWindow(others, 'phone', facts(430))).toBe(false);
    expect(await askForPhoneWindow(others, 'phone', facts(1512, 860, false))).toBe(false);
    expect(await askForPhoneWindow(others, 'tv', facts(1512))).toBe(false);
    expect(others.runtime.sent).toEqual([]);
  });

  it('never rejects when the read, a fact or the send fails', async () => {
    const failedRead = fakePlatform({ nowMs: T0 });
    failedRead.storage.failNextRead();
    expect(await askForPhoneWindow(failedRead, 'phone', facts(1512))).toBe(false);

    const throwing: WindowFacts = {
      innerWidth: () => {
        throw new Error('no window');
      },
      topFrame: () => true,
      availHeight: () => 800,
    };
    expect(await askForPhoneWindow(fakePlatform(), 'phone', throwing)).toBe(false);

    const failedSend = fakePlatform({ nowMs: T0 });
    failedSend.runtime.rejectSendMessage(new Error('Could not establish connection'));
    expect(await askForPhoneWindow(failedSend, 'phone', facts(1512))).toBe(true);
    expect(failedSend.runtime.sent).toHaveLength(1);
  });

  it('sends a finite height when the page reports none', async () => {
    const platform = fakePlatform({ nowMs: T0 });
    await askForPhoneWindow(platform, 'phone', facts(1512, Number.NaN));
    expect(platform.runtime.sent).toEqual([{ type: 'phone-window', availHeight: 0 }]);
  });
});
