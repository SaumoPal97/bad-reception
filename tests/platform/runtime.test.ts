import { describe, expect, it } from 'vitest';
import { FAKE_EXTENSION_ID, FakeRuntime } from '../../src/platform/runtime';
import type { Sender } from '../../src/platform/runtime';

const tabSender: Sender = { id: FAKE_EXTENSION_ID, tab: { id: 7 }, frameId: 0 };

describe('FakeRuntime', () => {
  it('has a fixed id', () => {
    expect(new FakeRuntime().id).toBe(FAKE_EXTENSION_ID);
    expect(new FakeRuntime('other-id').id).toBe('other-id');
  });

  it('passes the message and sender to the listener and resolves with its response', async () => {
    const runtime = new FakeRuntime();
    const received: [unknown, Sender][] = [];
    runtime.onMessage((message, sender, respond) => {
      received.push([message, sender]);
      respond({ ok: true });
    });
    const message = { type: 'get-state' };

    await expect(runtime.deliver(message, tabSender)).resolves.toEqual({ ok: true });
    expect(received).toEqual([[message, tabSender]]);
  });

  it('resolves with a response sent after the listener returned true', async () => {
    const runtime = new FakeRuntime();
    let returned = false;
    runtime.onMessage((message, sender, respond) => {
      void Promise.resolve().then(() => {
        respond({ ok: true, echo: message, tab: sender.tab?.id, afterReturn: returned });
      });
      returned = true;
      return true;
    });

    await expect(runtime.deliver({ type: 'tick' }, tabSender)).resolves.toEqual({
      ok: true,
      echo: { type: 'tick' },
      tab: 7,
      afterReturn: true,
    });
  });

  it('resolves with undefined when no listener responds or returns true', async () => {
    const runtime = new FakeRuntime();
    let called = 0;
    runtime.onMessage(() => {
      called += 1;
    });

    await expect(runtime.deliver({ type: 'tick' }, {})).resolves.toBeUndefined();
    expect(called).toBe(1);
  });

  it('keeps only the first response', async () => {
    const runtime = new FakeRuntime();
    runtime.onMessage((message, sender, respond) => {
      respond('first');
      respond('second');
    });

    await expect(runtime.deliver({}, tabSender)).resolves.toBe('first');
  });

  it('records sent messages and rejects them while told to', async () => {
    const runtime = new FakeRuntime();
    const error = new Error('Extension context invalidated.');
    runtime.rejectSendMessage(error, 1);

    await expect(runtime.sendMessage({ n: 1 })).rejects.toBe(error);
    await expect(runtime.sendMessage({ n: 2 })).resolves.toBeUndefined();
    expect(runtime.sent).toEqual([{ n: 1 }, { n: 2 }]);
  });

  it('fires install and startup listeners', () => {
    const runtime = new FakeRuntime();
    const heard: string[] = [];
    runtime.onInstalled(() => heard.push('installed'));
    runtime.onStartup(() => heard.push('startup'));

    runtime.fireInstalled();
    runtime.fireStartup();

    expect(heard).toEqual(['installed', 'startup']);
  });
});
