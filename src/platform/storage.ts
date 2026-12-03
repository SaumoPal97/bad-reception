/** One key's change, in the shape `chrome.storage.onChanged` reports it. */
export interface StorageChange {
  readonly oldValue?: unknown;
  readonly newValue?: unknown;
}

/** Listener for storage changes: the area name, then the changed keys. */
export type StorageChangeListener = (
  area: string,
  changes: Readonly<Record<string, StorageChange>>,
) => void;

/** The part of `chrome.storage.local` the extension uses. */
export interface StorageArea {
  /** Resolves with the stored value for `key`, or `undefined` when there is none. */
  get(key: string): Promise<unknown>;
  /** Stores `value` under `key`. */
  set(key: string, value: unknown): Promise<void>;
  /** Registers a listener for changes, called with the area name and the changes. */
  onChanged(listener: StorageChangeListener): void;
}

/**
 * Builds the real adapter over `chrome.storage.local`.
 *
 * Invariants: touches `chrome` only when a method is called, never when this
 * module loads or when this function runs; `get` resolves with exactly the
 * stored value for the key (or `undefined`); `set` writes only that key;
 * `onChanged` forwards every `chrome.storage.onChanged` event with its area
 * name, so callers filter on `'local'` themselves.
 */
export function chromeStorageLocal(): StorageArea {
  return {
    async get(key) {
      const items = await chrome.storage.local.get(key);
      return items[key];
    },
    async set(key, value) {
      await chrome.storage.local.set({ [key]: value });
    },
    onChanged(listener) {
      chrome.storage.onChanged.addListener((changes, areaName) => listener(areaName, changes));
    },
  };
}

/**
 * In-memory storage for tests, standing in for `chrome.storage.local`.
 *
 * Invariants: values are stored and returned as structured clones, so a caller
 * can never mutate stored data through a reference; a missing key reads as
 * `undefined`; every successful `set` (even one that stores an equal value)
 * calls each `onChanged` listener synchronously, in registration order, with
 * area `'local'` and `{ [key]: { oldValue, newValue } }`, where `oldValue` is
 * omitted when the key was absent, before the returned promise settles; a
 * forced failure rejects exactly one call of its kind and changes nothing.
 */
export class FakeStorage implements StorageArea {
  private readonly data = new Map<string, unknown>();
  private readonly listeners: StorageChangeListener[] = [];
  private readError: unknown = undefined;
  private writeError: unknown = undefined;
  private readFails = false;
  private writeFails = false;

  /** Resolves with a clone of the stored value, or rejects once if a read failure is pending. */
  async get(key: string): Promise<unknown> {
    if (this.readFails) {
      this.readFails = false;
      throw this.readError;
    }
    return this.data.has(key) ? structuredClone(this.data.get(key)) : undefined;
  }

  /**
   * Stores a clone of `value` and notifies listeners, or rejects once if a
   * write failure is pending (then nothing is stored and no listener runs).
   */
  async set(key: string, value: unknown): Promise<void> {
    if (this.writeFails) {
      this.writeFails = false;
      throw this.writeError;
    }
    const had = this.data.has(key);
    const oldValue = this.data.get(key);
    const stored = structuredClone(value);
    this.data.set(key, stored);
    const change: StorageChange = had
      ? { oldValue: structuredClone(oldValue), newValue: structuredClone(stored) }
      : { newValue: structuredClone(stored) };
    for (const listener of [...this.listeners]) {
      listener('local', { [key]: change });
    }
  }

  /** Registers a change listener. Listeners are never removed. */
  onChanged(listener: StorageChangeListener): void {
    this.listeners.push(listener);
  }

  /** Makes the next `get` reject with `error`; later reads succeed. */
  failNextRead(error: unknown = new Error('FakeStorage: forced read failure')): void {
    this.readFails = true;
    this.readError = error;
  }

  /** Makes the next `set` reject with `error` and store nothing; later writes succeed. */
  failNextWrite(error: unknown = new Error('FakeStorage: forced write failure')): void {
    this.writeFails = true;
    this.writeError = error;
  }
}
