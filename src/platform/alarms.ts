/** When an alarm fires: once at `when` (ms since the epoch), and/or every `periodInMinutes`. */
export interface AlarmInfo {
  readonly periodInMinutes?: number;
  readonly when?: number;
}

/** The part of `chrome.alarms` the extension uses. */
export interface Alarms {
  /** Creates the alarm `name`, replacing any existing alarm with that name. */
  create(name: string, info: AlarmInfo): Promise<void>;
  /** Resolves with the alarm `name`, or `null` when there is none. */
  get(name: string): Promise<{ readonly name: string } | null>;
  /** Removes the alarm `name`, if there is one. */
  clear(name: string): Promise<void>;
  /** Registers a listener called with the name of each alarm that fires. */
  onAlarm(listener: (name: string) => void): void;
}

/**
 * Builds the real adapter over `chrome.alarms`.
 *
 * Invariants: touches `chrome` only when a method is called, never when this
 * module loads or when this function runs; passes `name` and only the
 * `periodInMinutes` and `when` fields through to Chrome; `get` maps Chrome's
 * `undefined` to `null`; `onAlarm` forwards only the alarm's name.
 */
export function chromeAlarms(): Alarms {
  return {
    async create(name, info) {
      await chrome.alarms.create(name, {
        ...(info.periodInMinutes === undefined ? {} : { periodInMinutes: info.periodInMinutes }),
        ...(info.when === undefined ? {} : { when: info.when }),
      });
    },
    async get(name) {
      const alarm = await chrome.alarms.get(name);
      return alarm === undefined ? null : { name: alarm.name };
    },
    async clear(name) {
      await chrome.alarms.clear(name);
    },
    onAlarm(listener) {
      chrome.alarms.onAlarm.addListener((alarm) => listener(alarm.name));
    },
  };
}

/**
 * In-memory alarms for tests, standing in for `chrome.alarms`.
 *
 * Invariants: nothing fires on its own; an alarm fires only when a test calls
 * `fire(name)`; `create` replaces any alarm with the same name and records a
 * copy of its info; `get` resolves with `{ name }` exactly when the alarm
 * exists; firing an alarm without a period removes it, as Chrome does for
 * one-shot alarms, and firing a name that was never created still reaches the
 * listeners, so tests can check that unknown alarms are ignored.
 */
export class FakeAlarms implements Alarms {
  private readonly alarms = new Map<string, AlarmInfo>();
  private readonly listeners: ((name: string) => void)[] = [];

  /** Records the alarm and a copy of its info, replacing any alarm with that name. */
  async create(name: string, info: AlarmInfo): Promise<void> {
    this.alarms.set(name, { ...info });
  }

  /** Resolves with `{ name }` when the alarm exists, otherwise `null`. */
  async get(name: string): Promise<{ readonly name: string } | null> {
    return this.alarms.has(name) ? { name } : null;
  }

  /** Removes the alarm, if there is one. */
  async clear(name: string): Promise<void> {
    this.alarms.delete(name);
  }

  /** Registers an alarm listener. Listeners are never removed. */
  onAlarm(listener: (name: string) => void): void {
    this.listeners.push(listener);
  }

  /** The recorded info of the alarm `name`, or `undefined` when there is none. */
  info(name: string): AlarmInfo | undefined {
    const info = this.alarms.get(name);
    return info === undefined ? undefined : { ...info };
  }

  /** The names of all current alarms, in creation order. */
  names(): string[] {
    return [...this.alarms.keys()];
  }

  /**
   * Fires the alarm `name`: removes it first if it has no period, then calls
   * every listener synchronously, in registration order, with the name.
   */
  fire(name: string): void {
    const info = this.alarms.get(name);
    if (info !== undefined && info.periodInMinutes === undefined) this.alarms.delete(name);
    for (const listener of [...this.listeners]) {
      listener(name);
    }
  }
}
