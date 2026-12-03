/**
 * Who sent a message, as far as the extension needs to know. Declared
 * structurally so `chrome.runtime.MessageSender` fits it and tests can build one
 * by hand.
 */
export interface Sender {
  readonly id?: string;
  readonly tab?: { readonly id?: number; readonly windowId?: number };
  readonly frameId?: number;
  /** The sender document's lifecycle (`prerender`, `active`, `cached`, `pending_deletion`). */
  readonly documentLifecycle?: string;
  /** The sender frame's URL. */
  readonly url?: string;
}

/**
 * A message listener. It may call `respond` once, synchronously or later; it
 * returns `true` to keep the channel open for a later response.
 */
export type MessageListener = (
  message: unknown,
  sender: Sender,
  respond: (response: unknown) => void,
) => boolean | void;

/** The part of `chrome.runtime` the extension uses. */
export interface Runtime {
  /** The extension's own id. */
  readonly id: string;
  /** Sends a message to the extension's listeners and resolves with the response. */
  sendMessage(message: unknown): Promise<unknown>;
  /** Registers a listener for messages sent to the extension. */
  onMessage(listener: MessageListener): void;
  /** Registers a listener for install and update. */
  onInstalled(listener: () => void): void;
  /** Registers a listener for browser startup. */
  onStartup(listener: () => void): void;
}

/**
 * Builds the real adapter over `chrome.runtime`.
 *
 * Invariants: touches `chrome` only when a member is used, never when this
 * module loads or when this function runs (`id` is read on each access);
 * `onMessage` passes the message, Chrome's sender and Chrome's `sendResponse`
 * through unchanged and returns the listener's result to Chrome, so returning
 * `true` keeps the channel open; `onInstalled` drops Chrome's details argument.
 */
export function chromeRuntime(): Runtime {
  return {
    get id() {
      return chrome.runtime.id;
    },
    async sendMessage(message) {
      const response: unknown = await chrome.runtime.sendMessage(message);
      return response;
    },
    onMessage(listener) {
      chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) =>
        listener(message, sender, sendResponse),
      );
    },
    onInstalled(listener) {
      chrome.runtime.onInstalled.addListener(() => listener());
    },
    onStartup(listener) {
      chrome.runtime.onStartup.addListener(() => listener());
    },
  };
}

/** The extension id a `FakeRuntime` uses when none is given. */
export const FAKE_EXTENSION_ID = 'fake-extension-id';

/**
 * Answers a message given to `FakeRuntime.sendMessage`: returns the response,
 * or a promise of it. A throw or a rejected promise makes `sendMessage` reject.
 */
export type MessageResponder = (message: unknown) => unknown;

/**
 * In-memory runtime for tests, standing in for `chrome.runtime`.
 *
 * Invariants: `id` is fixed at construction; every `sendMessage` call is
 * recorded in `sent`, in call order, whether it resolves or rejects, and before
 * any responder runs; while a rejection is set, `sendMessage` rejects with that
 * error and the responder is not called; otherwise, with a responder set by
 * `respondWith`, it resolves with the responder's result (awaited when it is a
 * promise); with no responder it resolves with `undefined`. `sendMessage` never
 * reaches the message listeners (the worker never messages tabs, and content
 * scripts only need the call recorded); `deliver` follows
 * Chrome's rules: every listener is called in registration order, the first
 * `respond` call wins, and when no listener responded synchronously or
 * returned `true` the promise resolves with `undefined`.
 */
export class FakeRuntime implements Runtime {
  /** Every message passed to `sendMessage`, in call order. */
  readonly sent: unknown[] = [];
  private readonly messageListeners: MessageListener[] = [];
  private readonly installedListeners: (() => void)[] = [];
  private readonly startupListeners: (() => void)[] = [];
  private sendError: unknown = undefined;
  private sendRejections = 0;
  private responder: MessageResponder | undefined = undefined;

  /** Creates a runtime whose `id` is always `id`. */
  constructor(readonly id: string = FAKE_EXTENSION_ID) {}

  /**
   * Records the message, then rejects while a rejection is set; otherwise
   * resolves with the responder's result, or with `undefined` when no
   * responder is set.
   */
  async sendMessage(message: unknown): Promise<unknown> {
    this.sent.push(message);
    if (this.sendRejections > 0) {
      this.sendRejections -= 1;
      throw this.sendError;
    }
    const responder = this.responder;
    if (responder === undefined) return undefined;
    const response: unknown = await responder(message);
    return response;
  }

  /**
   * Makes later `sendMessage` calls resolve with `responder(message)`, or
   * resolve with `undefined` again when `responder` is `undefined`. A rejection
   * set by `rejectSendMessage` still takes precedence.
   */
  respondWith(responder: MessageResponder | undefined): void {
    this.responder = responder;
  }

  /** Registers a message listener. Listeners are never removed. */
  onMessage(listener: MessageListener): void {
    this.messageListeners.push(listener);
  }

  /** Registers an install listener. Listeners are never removed. */
  onInstalled(listener: () => void): void {
    this.installedListeners.push(listener);
  }

  /** Registers a startup listener. Listeners are never removed. */
  onStartup(listener: () => void): void {
    this.startupListeners.push(listener);
  }

  /**
   * Makes the next `times` calls to `sendMessage` reject with `error`
   * (every call, when `times` is omitted), until `stopRejecting` is called.
   */
  rejectSendMessage(error: unknown, times: number = Number.POSITIVE_INFINITY): void {
    this.sendError = error;
    this.sendRejections = Math.max(0, times);
  }

  /** Makes `sendMessage` resolve again. */
  stopRejecting(): void {
    this.sendError = undefined;
    this.sendRejections = 0;
  }

  /**
   * Delivers `message` from `sender` to the message listeners, as Chrome does
   * for a message sent to the extension, and resolves with the first response.
   * Resolves with `undefined` when no listener responded synchronously and none
   * returned `true`; stays pending when a listener returned `true` and never
   * responds; rejects when a listener throws before any response.
   */
  deliver(message: unknown, sender: Sender): Promise<unknown> {
    return new Promise<unknown>((resolve, reject) => {
      let settled = false;
      const respond = (response: unknown): void => {
        if (settled) return;
        settled = true;
        resolve(response);
      };
      let keepOpen = false;
      try {
        for (const listener of [...this.messageListeners]) {
          if (listener(message, sender, respond) === true) keepOpen = true;
        }
      } catch (error) {
        if (!settled) {
          settled = true;
          reject(error);
        }
        return;
      }
      if (!keepOpen && !settled) {
        settled = true;
        resolve(undefined);
      }
    });
  }

  /** Calls every install listener synchronously, in registration order. */
  fireInstalled(): void {
    for (const listener of [...this.installedListeners]) {
      listener();
    }
  }

  /** Calls every startup listener synchronously, in registration order. */
  fireStartup(): void {
    for (const listener of [...this.startupListeners]) {
      listener();
    }
  }
}
