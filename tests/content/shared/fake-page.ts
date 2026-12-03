import type { Cancel, PageEnv } from '../../../src/content/shared/page';

/**
 * An in-memory `PageEnv` for tests.
 *
 * `repeat` delegates to the global `setInterval`, so Vitest fake timers
 * (`vi.useFakeTimers()` with `vi.advanceTimersByTime`) drive it, and real
 * timers work too. The page's visibility, URL and lifecycle events change only
 * when a test calls `setVisible`, `setUrl`, `fireVisibilityChange`,
 * `firePageHide` or `firePageShow`. `activeIntervals` and `listenerCount` let
 * a test check that everything started has been stopped.
 */
export class FakePage implements PageEnv {
  private visible: boolean;
  private href: string;
  private readonly visibilityListeners = new Set<() => void>();
  private readonly pageHideListeners = new Set<(persisted: boolean) => void>();
  private readonly pageShowListeners = new Set<(persisted: boolean) => void>();
  private intervals = 0;

  /** Creates a page showing `href`, visible unless `visible` is false. */
  constructor(href = 'https://www.youtube.com/', visible = true) {
    this.href = href;
    this.visible = visible;
  }

  isVisible(): boolean {
    return this.visible;
  }

  url(): string {
    return this.href;
  }

  onVisibilityChange(listener: () => void): Cancel {
    const entry = (): void => listener();
    this.visibilityListeners.add(entry);
    return () => {
      this.visibilityListeners.delete(entry);
    };
  }

  onPageHide(listener: (persisted: boolean) => void): Cancel {
    const entry = (persisted: boolean): void => listener(persisted);
    this.pageHideListeners.add(entry);
    return () => {
      this.pageHideListeners.delete(entry);
    };
  }

  onPageShow(listener: (persisted: boolean) => void): Cancel {
    const entry = (persisted: boolean): void => listener(persisted);
    this.pageShowListeners.add(entry);
    return () => {
      this.pageShowListeners.delete(entry);
    };
  }

  repeat(callback: () => void, periodMs: number): Cancel {
    const id = setInterval(callback, periodMs);
    this.intervals += 1;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      clearInterval(id);
      this.intervals -= 1;
    };
  }

  /** Changes the URL without any event, as an in-page navigation does. */
  setUrl(href: string): void {
    this.href = href;
  }

  /** Sets the visibility and, when it changed, fires `visibilitychange`. */
  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.fireVisibilityChange();
  }

  /** Fires `visibilitychange` without changing the visibility. */
  fireVisibilityChange(): void {
    for (const listener of [...this.visibilityListeners]) listener();
  }

  /** Fires `pagehide` with the given `persisted` flag. */
  firePageHide(persisted = false): void {
    for (const listener of [...this.pageHideListeners]) listener(persisted);
  }

  /** Fires `pageshow` with the given `persisted` flag. */
  firePageShow(persisted = false): void {
    for (const listener of [...this.pageShowListeners]) listener(persisted);
  }

  /** The number of intervals started with `repeat` and not yet cancelled. */
  get activeIntervals(): number {
    return this.intervals;
  }

  /** The number of registered visibilitychange, pagehide and pageshow listeners. */
  get listenerCount(): number {
    return (
      this.visibilityListeners.size + this.pageHideListeners.size + this.pageShowListeners.size
    );
  }
}
