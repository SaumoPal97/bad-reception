import type { Platform } from '../../platform';
import { mountEffects, type EffectsHook, type Mode } from './mount';
import type { PageEnv } from './page';
import { startReadingSource, type RunningReadingSource } from './reading-source';
import { startReporter, type Reporter } from './report';

/** A started content script, which its owner (or a test) can stop. */
export interface ContentScript {
  /**
   * Stops the reporter and the Reading_Source and runs the Effects_Hook's
   * cleanup if it has not run yet. Idempotent.
   */
  stop(): void;
}

/**
 * Starts a content script: the reporter, the Reading_Source and the
 * Effects_Hook, in that order.
 *
 * Invariants:
 * - starts exactly one reporter and gives the Reading_Source the reporter's
 *   `classification` getter, so `source.classification()` is always the
 *   reporter's current Classification;
 * - calls `hook` (by default `mountEffects`) exactly once, with `mode` and the
 *   running Reading_Source, unless the reporter finds the extension context
 *   already invalid while it starts; then neither the Reading_Source nor the
 *   hook is started, since nothing can be reported and no effect is mounted;
 * - the first of context invalidation and `stop()` stops the reporter and the
 *   Reading_Source and runs the hook's cleanup; later calls do nothing; the
 *   cleanup runs at most once, and exactly once if the hook returned one and
 *   the script was ended, even when the end came while the hook was running;
 * - an error thrown by the cleanup is swallowed, so invalidation never
 *   becomes an uncaught error;
 * - touches no DOM, `window`, timer, clock or `chrome` global itself; the
 *   page and the adapters come in as arguments.
 */
export function startContentScript(
  mode: Mode,
  platform: Platform,
  page: PageEnv,
  hook: EffectsHook = mountEffects,
): ContentScript {
  let ended = false;
  let reporter: Reporter | null = null;
  let source: RunningReadingSource | null = null;
  let cleanup: (() => void) | null = null;

  const runCleanup = (): void => {
    const run = cleanup;
    cleanup = null;
    if (run === null) return;
    try {
      run();
    } catch {
      // The content script is shutting down; nothing is left to report the error to.
    }
  };

  // The reporter can report an invalid context while `startReporter` is still
  // running, before `reporter` is assigned, so each piece is checked here and
  // the start sequence below checks `ended` before starting the next piece.
  const end = (): void => {
    if (ended) return;
    ended = true;
    reporter?.stop();
    source?.stop();
    runCleanup();
  };

  const started = startReporter(platform, page, end);
  reporter = started;
  if (ended) return { stop: end };

  source = startReadingSource(platform, page, () => started.classification());
  const result = hook(mode, source);
  if (typeof result === 'function') cleanup = result;
  // If the script was ended while the hook ran, its cleanup arrived too late for `end`.
  if (ended) runCleanup();

  return { stop: end };
}
