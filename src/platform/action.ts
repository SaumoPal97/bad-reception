/** The part of `chrome.action` the extension uses. None of it needs a permission. */
export interface Action {
  /** Sets the badge text on the toolbar icon. An empty string removes the badge. */
  setBadgeText(text: string): Promise<void>;
  /** Sets the badge background colour, as a CSS colour string such as `#1f7a3a`. */
  setBadgeBackgroundColor(colour: string): Promise<void>;
  /** Sets the toolbar icon's title (its tooltip and accessible name). */
  setTitle(title: string): Promise<void>;
}

/**
 * Builds the real adapter over `chrome.action`.
 *
 * Invariants: touches `chrome` only when a method is called, never when this
 * module loads or when this function runs; passes only `text`, `color` or
 * `title` to Chrome, with no `tabId`, so the value applies to every tab;
 * errors and rejections from Chrome are passed on to the caller.
 */
export function chromeAction(): Action {
  return {
    async setBadgeText(text) {
      await chrome.action.setBadgeText({ text });
    },
    async setBadgeBackgroundColor(colour) {
      await chrome.action.setBadgeBackgroundColor({ color: colour });
    },
    async setTitle(title) {
      await chrome.action.setTitle({ title });
    },
  };
}

/**
 * An in-memory toolbar action for tests, standing in for `chrome.action`.
 *
 * Invariants: `text`, `colour` and `title` hold the last value set (empty
 * strings before any call); every call is recorded in `calls` in call order,
 * before any failure; after `failNext(n)` the next `n` calls reject and leave
 * the held value unchanged.
 */
export class FakeAction implements Action {
  /** Every call, in order, as `[method, value]`. */
  readonly calls: Array<readonly [keyof Action, string]> = [];
  text = '';
  colour = '';
  title = '';
  private failures = 0;

  /** Makes the next `count` calls (1 when omitted) reject. */
  failNext(count = 1): void {
    this.failures += count;
  }

  async setBadgeText(text: string): Promise<void> {
    this.record('setBadgeText', text);
    this.text = text;
  }

  async setBadgeBackgroundColor(colour: string): Promise<void> {
    this.record('setBadgeBackgroundColor', colour);
    this.colour = colour;
  }

  async setTitle(title: string): Promise<void> {
    this.record('setTitle', title);
    this.title = title;
  }

  /** Records the call and throws when a failure is pending. */
  private record(method: keyof Action, value: string): void {
    this.calls.push([method, value]);
    if (this.failures > 0) {
      this.failures -= 1;
      throw new Error(`FakeAction: ${method} failed`);
    }
  }
}
