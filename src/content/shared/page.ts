/** Stops something started through a `PageEnv`. Calling it again does nothing. */
export type Cancel = () => void;

/**
 * The few page facts and events the content scripts use, so the Reading_Source
 * and the reporter run in Node tests against a fake page.
 *
 * Every `on…` method registers one listener and returns a `Cancel` that
 * removes exactly that listener. `repeat` replaces `setInterval` and
 * `clearInterval`: it returns a `Cancel` instead of a handle, so no timer
 * handle type (a number in the DOM typings, a `Timeout` object in the Node
 * typings) leaks into the modules that use it.
 */
export interface PageEnv {
  /** True exactly when `document.visibilityState` is `visible`. Never reads window focus. */
  isVisible(): boolean;
  /** The top-level document's current URL (`location.href`). */
  url(): string;
  /** Calls `listener` on each `visibilitychange` of the document. */
  onVisibilityChange(listener: () => void): Cancel;
  /** Calls `listener` with the event's `persisted` flag on each `pagehide`. */
  onPageHide(listener: (persisted: boolean) => void): Cancel;
  /** Calls `listener` with the event's `persisted` flag on each `pageshow`. */
  onPageShow(listener: (persisted: boolean) => void): Cancel;
  /** Calls `callback` every `periodMs` until the returned `Cancel` is called. */
  repeat(callback: () => void, periodMs: number): Cancel;
}

/** Wraps a removal so that the second and later calls do nothing. */
function once(remove: () => void): Cancel {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    remove();
  };
}

/**
 * Builds the `PageEnv` over the real `document`, `window` and `location`.
 *
 * Invariants: this is the only content module that touches those globals;
 * importing the module or calling this function touches none of them, each
 * member reaches the page only when it is called, so the module loads in Node;
 * `isVisible` reads `document.visibilityState` and nothing else; every listener
 * and interval it starts is removed by its `Cancel`, and each `Cancel` is
 * idempotent; it adds no DOM nodes or styles to the page.
 */
export function browserPage(): PageEnv {
  return {
    isVisible: () => document.visibilityState === 'visible',
    url: () => location.href,
    onVisibilityChange(listener) {
      const handler = (): void => listener();
      document.addEventListener('visibilitychange', handler);
      return once(() => document.removeEventListener('visibilitychange', handler));
    },
    onPageHide(listener) {
      const handler = (event: PageTransitionEvent): void => listener(event.persisted);
      window.addEventListener('pagehide', handler);
      return once(() => window.removeEventListener('pagehide', handler));
    },
    onPageShow(listener) {
      const handler = (event: PageTransitionEvent): void => listener(event.persisted);
      window.addEventListener('pageshow', handler);
      return once(() => window.removeEventListener('pageshow', handler));
    },
    repeat(callback, periodMs) {
      const id = window.setInterval(callback, periodMs);
      return once(() => window.clearInterval(id));
    },
  };
}

/** The window facts the Phone_Window request needs (device-frame Requirement 13.2). */
export interface BrowserWindowFacts {
  innerWidth(): number;
  topFrame(): boolean;
  availHeight(): number;
}

/**
 * Builds the window facts over the real `window` and `screen`.
 *
 * Invariants: importing the module or calling this function touches no global; each
 * member reads one value when called and changes nothing: `innerWidth` is
 * `window.innerWidth`, `topFrame` is `window.top === window` (false if it cannot be
 * read), and `availHeight` is `screen.availHeight`.
 */
export function browserWindowFacts(): BrowserWindowFacts {
  return {
    innerWidth: () => window.innerWidth,
    topFrame: () => {
      try {
        return window.top === window;
      } catch {
        return false;
      }
    },
    availHeight: () => window.screen.availHeight,
  };
}
