import { describe, expect, it } from 'vitest';
import { validateMessage, type Sender } from '../../src/background/messages';

const EXTENSION_ID = 'test-extension-id';

const tabSender: Sender = { id: EXTENSION_ID, tab: { id: 7 }, frameId: 0 };
const pageSender: Sender = { id: EXTENSION_ID };

const report = { type: 'report', intent: 'passive', visible: true };

/** Validates a message sent from one of the extension's own pages. */
function control(message: unknown): ReturnType<typeof validateMessage> {
  return validateMessage(message, pageSender, EXTENSION_ID);
}

describe('validateMessage', () => {
  it('accepts a report from the top frame of a tab', () => {
    expect(validateMessage(report, tabSender, EXTENSION_ID)).toEqual({
      kind: 'report',
      tabId: 7,
      intent: 'passive',
      visible: true,
    });
  });

  it('rejects a report from a sub-frame', () => {
    expect(validateMessage(report, { ...tabSender, frameId: 1 }, EXTENSION_ID)).toBeNull();
  });

  it('rejects a report from a sender with no tab', () => {
    expect(validateMessage(report, { id: EXTENSION_ID, frameId: 0 }, EXTENSION_ID)).toBeNull();
  });

  it('rejects a report from a tab with a negative or fractional id', () => {
    expect(validateMessage(report, { tab: { id: -1 }, frameId: 0 }, EXTENSION_ID)).toBeNull();
    expect(validateMessage(report, { tab: { id: 1.5 }, frameId: 0 }, EXTENSION_ID)).toBeNull();
  });

  it('rejects a report with an extra field', () => {
    expect(validateMessage({ ...report, url: 'x' }, tabSender, EXTENSION_ID)).toBeNull();
  });

  it('rejects a report with an unknown intent or a non-boolean visible', () => {
    expect(validateMessage({ ...report, intent: 'away' }, tabSender, EXTENSION_ID)).toBeNull();
    expect(validateMessage({ ...report, visible: 'yes' }, tabSender, EXTENSION_ID)).toBeNull();
  });

  it('accepts get-state from an extension page', () => {
    expect(validateMessage({ type: 'get-state' }, pageSender, EXTENSION_ID)).toEqual({
      kind: 'get-state',
    });
  });

  it('rejects get-state from a tab', () => {
    expect(validateMessage({ type: 'get-state' }, tabSender, EXTENSION_ID)).toBeNull();
  });

  it('rejects get-state from another extension', () => {
    expect(validateMessage({ type: 'get-state' }, { id: 'other' }, EXTENSION_ID)).toBeNull();
  });

  it('accepts update-settings with a flag and overrides', () => {
    const message = {
      type: 'update-settings',
      settings: { calmEffects: true, rateOverrides: { passiveDrainPerMinute: 5 } },
    };
    expect(validateMessage(message, pageSender, EXTENSION_ID)).toEqual({
      kind: 'update-settings',
      settings: { calmEffects: true, rateOverrides: { passiveDrainPerMinute: 5 } },
    });
  });

  it('rejects update-settings with no settings', () => {
    const message = { type: 'update-settings', settings: {} };
    expect(validateMessage(message, pageSender, EXTENSION_ID)).toBeNull();
  });

  it('rejects update-settings with a string flag', () => {
    const message = { type: 'update-settings', settings: { demoMode: 'true' } };
    expect(validateMessage(message, pageSender, EXTENSION_ID)).toBeNull();
  });

  it('rejects update-settings with an unknown override field', () => {
    const message = { type: 'update-settings', settings: { rateOverrides: { speed: 1 } } };
    expect(validateMessage(message, pageSender, EXTENSION_ID)).toBeNull();
  });

  it('accepts set-signal from 0 to 100', () => {
    expect(control({ type: 'set-signal', signal: 0 })).toEqual({ kind: 'set-signal', signal: 0 });
    expect(control({ type: 'set-signal', signal: 7 })).toEqual({ kind: 'set-signal', signal: 7 });
  });

  it('rejects set-signal with 101 or NaN', () => {
    expect(control({ type: 'set-signal', signal: 101 })).toBeNull();
    expect(control({ type: 'set-signal', signal: NaN })).toBeNull();
  });

  it('rejects null, an array and a number', () => {
    expect(validateMessage(null, pageSender, EXTENSION_ID)).toBeNull();
    expect(validateMessage([{ type: 'get-state' }], pageSender, EXTENSION_ID)).toBeNull();
    expect(validateMessage(42, pageSender, EXTENSION_ID)).toBeNull();
  });

  it('rejects tick and focus-end, which are not messages', () => {
    expect(validateMessage({ type: 'tick' }, pageSender, EXTENSION_ID)).toBeNull();
    expect(validateMessage({ type: 'focus-end' }, pageSender, EXTENSION_ID)).toBeNull();
  });

  it('returns null for a throwing getter or a revoked proxy instead of throwing', () => {
    const getter = {
      type: 'get-state',
      get extra(): never {
        throw new Error('boom');
      },
    };
    const { proxy, revoke } = Proxy.revocable({ type: 'get-state' }, {});
    const revokedSender = Proxy.revocable<Sender>({}, {});
    revoke();
    revokedSender.revoke();
    expect(validateMessage(getter, pageSender, EXTENSION_ID)).toBeNull();
    expect(validateMessage(proxy, pageSender, EXTENSION_ID)).toBeNull();
    expect(validateMessage({ type: 'get-state' }, revokedSender.proxy, EXTENSION_ID)).toBeNull();
  });
});
