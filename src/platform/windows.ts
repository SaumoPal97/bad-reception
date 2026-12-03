/** A browser window as far as the extension needs to know: its id and its type. */
export interface WindowFacts {
  readonly id: number;
  /** `normal`, `popup`, `panel`, `app` or `devtools`. */
  readonly type: string;
}

/** What the extension passes to `chrome.windows.create`: one tab moved into a popup window. */
export interface PopupWindowInfo {
  readonly tabId: number;
  readonly type: 'popup';
  readonly width: number;
  readonly height: number;
  readonly focused: true;
}

/** The part of `chrome.windows` the extension uses. It needs no permission. */
export interface Windows {
  /** Resolves with the window's id and type, or `null` when it does not exist. */
  get(windowId: number): Promise<WindowFacts | null>;
  /** Creates a window holding the given tab, moving the tab out of its old window. */
  create(info: PopupWindowInfo): Promise<void>;
}

/**
 * Builds the real adapter over `chrome.windows`.
 *
 * Invariants: touches `chrome` only when a method is called, never when this
 * module loads or when this function runs; `get` passes the id through and
 * maps a window without an id or type to `null`; `create` passes exactly
 * `tabId`, `type`, `width`, `height` and `focused` to Chrome and drops the
 * window Chrome returns. Errors and rejections from Chrome are passed on.
 */
export function chromeWindows(): Windows {
  return {
    async get(windowId) {
      const found = await chrome.windows.get(windowId);
      if (typeof found.id !== 'number' || typeof found.type !== 'string') return null;
      return { id: found.id, type: found.type };
    },
    async create(info) {
      await chrome.windows.create({
        tabId: info.tabId,
        type: info.type,
        width: info.width,
        height: info.height,
        focused: info.focused,
      });
    },
  };
}

/**
 * In-memory windows for tests, standing in for `chrome.windows`.
 *
 * Invariants: knows only the windows a test adds with `setWindow`; `get`
 * resolves with a copy of `{ id, type }`, or `null` for an unknown id, and
 * rejects once after `failNextGet`; `create` records a copy of its info in
 * `created` (in call order, before any failure), rejects once after
 * `failNextCreate`, and otherwise adds a new `popup` window with the next
 * free id and records that the tab now lives there (`windowOfTab`), as
 * Chrome moves a tab into the window it creates.
 */
export class FakeWindows implements Windows {
  /** Every `create` call's info, in call order. */
  readonly created: PopupWindowInfo[] = [];
  private readonly windows = new Map<number, string>();
  private readonly tabs = new Map<number, number>();
  private nextId = 1000;
  private getFailures = 0;
  private createFailures = 0;

  /** Adds or replaces the window `id` with the given type. */
  setWindow(id: number, type: string): void {
    this.windows.set(id, type);
    this.nextId = Math.max(this.nextId, id + 1);
  }

  /** Records that the tab lives in the window `windowId`. */
  setTab(tabId: number, windowId: number): void {
    this.tabs.set(tabId, windowId);
  }

  /** The window the tab lives in, or undefined when the test never placed it. */
  windowOfTab(tabId: number): number | undefined {
    return this.tabs.get(tabId);
  }

  /** The type of the window `id`, or undefined when there is none. */
  typeOf(id: number): string | undefined {
    return this.windows.get(id);
  }

  /** Makes the next `get` reject. */
  failNextGet(): void {
    this.getFailures += 1;
  }

  /** Makes the next `create` reject. */
  failNextCreate(): void {
    this.createFailures += 1;
  }

  async get(windowId: number): Promise<WindowFacts | null> {
    if (this.getFailures > 0) {
      this.getFailures -= 1;
      throw new Error('FakeWindows: get failed');
    }
    const type = this.windows.get(windowId);
    return type === undefined ? null : { id: windowId, type };
  }

  async create(info: PopupWindowInfo): Promise<void> {
    this.created.push({ ...info });
    if (this.createFailures > 0) {
      this.createFailures -= 1;
      throw new Error('FakeWindows: create failed');
    }
    const id = this.nextId;
    this.nextId += 1;
    this.windows.set(id, info.type);
    this.tabs.set(info.tabId, id);
  }
}
