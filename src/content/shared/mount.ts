import type { Classification, Mode } from '../../intent';
import { mountPhoneRenderer } from '../phone/renderer';
import { mountTvRenderer } from '../tv/renderer';
import { calmFlag } from './calm';
import { browserRenderEnv } from './dom';
import { modelFrame, modelUse, startModel, type EffectsModel } from './effects-model';
import { viewportScreenBox, type Box } from './layout';
import type { SignalReading } from './reading';
import type { ReadingSource } from './reading-source';
import type { FrameInput, RendererHandle } from './renderer-types';
import {
  VIEWPORT_SCREEN_Z_INDEX,
  YOUTUBE_PLAYER_Z_INDEX,
  findFeed,
  findFeedImages,
  findNavigation,
  findYouTubeChrome,
  findYouTubePlayer,
  type YouTubeChrome,
  type YouTubeElements,
} from './selectors';

/**
 * Which effects a content script shows: `tv` on YouTube, `phone` on the
 * social sites. The same type the intent module puts in a Classification.
 */
export type { Mode };

/**
 * The Effects_Hook: called once per content script with its Mode and the
 * Reading_Source. It may return a cleanup function, which the content script
 * calls once when the extension context is invalidated.
 */
export interface EffectsHook {
  (mode: Mode, source: ReadingSource): (() => void) | void;
}

/** The media query behind the Calm_Flag's first input (Requirement 5.1). */
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** How long a missing element waits before it is looked up again (Requirement 14.6). */
const LOOKUP_RETRY_MS = 1000;

/** The Seed used only when no `crypto.getRandomValues` is available. */
const FALLBACK_SEED = 0x2545f491;

/**
 * The Screen the Effects want: the Player_Screen on `watch` or `shorts`, the
 * Viewport_Screen elsewhere on YouTube, or the Feed_Region of a social site.
 */
type ScreenKey = 'watch' | 'shorts' | 'viewport' | 'feed-x' | 'feed-instagram';

/** The elements found for the Player_Screen on `watch` or `shorts`. */
interface PlayerFound {
  readonly key: 'watch' | 'shorts';
  readonly player: YouTubeElements | null;
}

/** The elements found for the Viewport_Screen. */
interface ViewportFound {
  readonly key: 'viewport';
  readonly chrome: YouTubeChrome;
}

/** The elements found for the Feed_Region of a social site. */
interface FeedFound {
  readonly key: 'feed-x' | 'feed-instagram';
  readonly site: 'x' | 'instagram';
  readonly feed: HTMLElement | null;
  readonly navigation: readonly HTMLElement[];
}

/** The elements found for a Screen by the Selector_Module, discriminated on `key`. */
type Found = PlayerFound | ViewportFound | FeedFound;

/** True when the found elements are for the Player_Screen. */
function isPlayerFound(found: Found): found is PlayerFound {
  return found.key === 'watch' || found.key === 'shorts';
}

/** True when the found elements are for the Feed_Region. */
function isFeedFound(found: Found): found is FeedFound {
  return found.key === 'feed-x' || found.key === 'feed-instagram';
}

/** The Screen the hook currently shows, and what it found for it. */
interface MountedScreen {
  readonly key: ScreenKey;
  /** Null on `watch` and `shorts` while no player is found: nothing is shown. */
  readonly handle: RendererHandle | null;
  /** Found elements whose replacement or leaving the document starts a rebuild. */
  readonly watched: readonly Element[];
  /** The `performance.now()` time of the last lookup. */
  readonly lookedUpAtMs: number;
}

/** A new 32-bit Seed from `crypto.getRandomValues`, or FALLBACK_SEED without it. */
function chooseSeed(): number {
  try {
    const random = globalThis.crypto;
    if (random !== undefined && typeof random.getRandomValues === 'function') {
      const word = random.getRandomValues(new Uint32Array(1))[0];
      if (word !== undefined) return word;
    }
  } catch {
    // Fall through to the fixed Seed: the Effects never raise an error or log.
  }
  return FALLBACK_SEED;
}

/** The Screen for a Classification, or null when no effect is shown. */
function wantedScreen(mode: Mode, classification: Classification): ScreenKey | null {
  if (classification.intent === 'untracked') return null;
  if (mode === 'tv') {
    if (classification.site !== 'youtube') return null;
    const surface = classification.surface;
    return surface === 'watch' || surface === 'shorts' ? surface : 'viewport';
  }
  if (classification.site === 'x') return 'feed-x';
  if (classification.site === 'instagram') return 'feed-instagram';
  return null;
}

/** Looks up the elements a Screen needs, through the Selector_Module only. */
function lookUp(key: ScreenKey, doc: Document): Found {
  switch (key) {
    case 'watch':
    case 'shorts':
      return { key, player: findYouTubePlayer(doc, key) };
    case 'viewport':
      return { key, chrome: findYouTubeChrome(doc) };
    case 'feed-x':
    case 'feed-instagram': {
      const site = key === 'feed-x' ? 'x' : 'instagram';
      return { key, site, feed: findFeed(doc, site), navigation: findNavigation(doc, site) };
    }
  }
}

/** The found elements whose replacement or leaving the document means a rebuild. */
function watchedOf(found: Found): readonly Element[] {
  if (isPlayerFound(found)) {
    return found.player === null ? [] : [found.player.player, found.player.video];
  }
  if (isFeedFound(found)) return found.feed === null ? [] : [found.feed];
  return [];
}

/** True when both lists hold the same elements in the same order. */
function sameElements(a: readonly Element[], b: readonly Element[]): boolean {
  return a.length === b.length && a.every((element, i) => element === b[i]);
}

/** The element's box in viewport coordinates, or null when it is missing or gone. */
function boxOf(element: Element | null): Box | null {
  if (element === null || !element.isConnected) return null;
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

/** The boxes of the elements still in the document. */
function boxesOf(elements: readonly Element[]): Box[] {
  const boxes: Box[] = [];
  for (const element of elements) {
    const box = boxOf(element);
    if (box !== null) boxes.push(box);
  }
  return boxes;
}

/** Runs `fn`, swallowing any throw: tearing down must finish and must not log. */
function quietly(fn: () => void): void {
  try {
    fn();
  } catch {
    // Swallowed: the Effects never raise an uncaught error or log.
  }
}

/**
 * The Effects_Hook: wires the Reading_Source to the TV_Renderer (Mode `tv`) or the
 * Phone_Renderer (Mode `phone`).
 *
 * Invariants:
 * - chooses one Seed per call from `crypto.getRandomValues` (a fixed Seed only when that
 *   is missing) and starts one Effects_Model with `startModel()`, so one Visit lasts as
 *   long as the content script and in-page navigation never starts a new one; the model is
 *   advanced only by the live renderer's `frame` and `onUse` (Requirements 6.5, 9.8);
 * - subscribes to the Reading_Source exactly once; on each notification it stores the
 *   reading as the Live_Reading, stores `settings().muteEffectsSound`, and recomputes the
 *   Calm_Flag as `calmFlag(prefers-reduced-motion matches, settings().calmEffects)`; a
 *   `change` listener on the media query updates it between notifications, so either
 *   change shows within 1000 ms (Requirements 5.1, 5.2, 26.3, 26.6);
 * - while the Classification's intent is `untracked` no renderer exists (26.4); otherwise
 *   the Screen is the Player_Screen on `watch` and `shorts`, the Viewport_Screen elsewhere
 *   in Mode `tv`, and the Feed_Region in Mode `phone` (15.1, 16.1, 19.1, 26.1, 26.2);
 * - elements are found only through the Selector_Module. They are looked up again when the
 *   Screen changes or a found element leaves the document, and on the player and
 *   Feed_Region Screens also on the first notification at least 1000 ms after the last
 *   lookup (so a missing element is looked for every second while visible); the renderer
 *   is rebuilt only when that lookup finds a different player, video or Feed_Region. On
 *   `watch` and `shorts` with no player nothing is shown; with no Feed_Region the
 *   Phone_Renderer shows only the Reception_Indicator (14.4 to 14.6, 19.5). The masthead,
 *   side guide and Navigation_Elements are refreshed on each notification that wakes the
 *   renderer, without a rebuild;
 * - each renderer's `frame(t)` runs `modelFrame` on the Live_Reading and returns its
 *   reading, `showControl` and `idle` with the current Calm_Flag and mute setting; its
 *   `onUse(t)` runs `modelUse` and wakes the renderer (9.7). A notification wakes the
 *   renderer unless the last frame was idle and the Live_Reading is stage 0, so a clear
 *   page requests no animation frame;
 * - the hook's own work, and any renderer error, is guarded: the first throw destroys
 *   every renderer and no renderer is mounted again until the next page load, with no
 *   uncaught error and no console output (14.7);
 * - with no DOM (no `window` or `document`, as in Node tests) it still subscribes and
 *   tracks the reading and settings, but mounts nothing, touches no page and throws
 *   nothing;
 * - never touches the `chrome` global, a timer or storage; adds no Host_DOM node itself
 *   (the renderers add only their own Shadow_Host);
 * - always returns a cleanup that unsubscribes, removes the media-query listener and
 *   destroys every renderer; calling it again does nothing (26.5);
 * - keeps the `EffectsHook` signature, so the content-script entries are unchanged (26.7).
 */
export const mountEffects: EffectsHook = (mode, source) => {
  const win = typeof window === 'undefined' || typeof document === 'undefined' ? null : window;
  const seed = chooseSeed();
  let model: EffectsModel = startModel();
  let live: SignalReading | null = null;
  let reducedMotion = false;
  let calmSetting = false;
  let calm = false;
  let muteSound = false;
  let lastIdle = false;
  let failed = false;
  let disposed = false;
  let screen: MountedScreen | null = null;
  let found: Found | null = null;
  let query: MediaQueryList | null = null;
  let removeQueryListener = (): void => {
    // Replaced once the media-query listener is added.
  };
  let unsubscribe = (): void => {
    // Replaced once the hook has subscribed.
  };

  const destroyScreen = (): void => {
    const current = screen;
    screen = null;
    found = null;
    lastIdle = false;
    const handle = current?.handle ?? null;
    if (handle !== null) quietly(() => handle.destroy());
  };

  const fail = (): void => {
    failed = true;
    destroyScreen();
  };

  const wake = (): void => {
    const handle = screen?.handle ?? null;
    if (handle !== null) handle.wake();
  };

  const frame = (nowMs: number): FrameInput => {
    const reading = live ?? source.current();
    const step = modelFrame(model, reading, nowMs);
    model = step.model;
    lastIdle = step.idle;
    return {
      reading: step.reading,
      calm,
      muteSound,
      showControl: step.showControl,
      idle: step.idle,
    };
  };

  const onUse = (nowMs: number): void => {
    model = modelUse(model, nowMs);
    lastIdle = false;
    wake();
  };

  const onError = (): void => fail();

  const mountRenderer = (doc: Document, next: Found): RendererHandle | null => {
    if (win === null) return null;
    const env = browserRenderEnv(win);
    const common = { frame, onUse, seed, env, onError };
    switch (next.key) {
      case 'watch':
      case 'shorts': {
        const player = next.player;
        if (player === null) return null;
        return mountTvRenderer({
          ...common,
          mount: player.player,
          picture: player.video,
          insertAfter: player.videoContainer,
          avoid: () => {
            const latest = found;
            const fresh = latest !== null && isPlayerFound(latest) ? latest.player : null;
            return boxesOf(fresh === null ? player.controls : fresh.controls);
          },
          zIndex: YOUTUBE_PLAYER_Z_INDEX,
        });
      }
      case 'viewport':
        return mountTvRenderer({
          ...common,
          mount: doc.documentElement,
          picture: null,
          screen: () => {
            const latest = found;
            const page = latest !== null && latest.key === 'viewport' ? latest.chrome : next.chrome;
            return viewportScreenBox(env.viewport(), boxOf(page.masthead), boxOf(page.guide));
          },
          avoid: () => [],
          zIndex: VIEWPORT_SCREEN_Z_INDEX,
        });
      case 'feed-x':
      case 'feed-instagram':
        return mountPhoneRenderer({
          ...common,
          mount: doc.documentElement,
          feed: next.feed,
          images: findFeedImages,
          avoid: () => {
            const latest = found;
            const navigation =
              latest !== null && isFeedFound(latest) ? latest.navigation : next.navigation;
            return boxesOf(navigation);
          },
        });
    }
  };

  const mountFound = (doc: Document, next: Found, nowMs: number): void => {
    const handle = mountRenderer(doc, next);
    if (failed) {
      // The renderer failed while it was built; nothing is mounted until the next page load.
      if (handle !== null) quietly(() => handle.destroy());
      return;
    }
    found = next;
    screen = { key: next.key, handle, watched: watchedOf(next), lookedUpAtMs: nowMs };
    lastIdle = false;
  };

  /** Refreshes the masthead, guide and navigation, which only move the drawn area. */
  const refresh = (doc: Document): void => {
    const current = found;
    if (current === null) return;
    if (current.key === 'viewport') {
      found = { key: 'viewport', chrome: findYouTubeChrome(doc) };
    } else if (isFeedFound(current)) {
      found = { ...current, navigation: findNavigation(doc, current.site) };
    }
  };

  const update = (reading: SignalReading): void => {
    if (disposed || failed) return;
    try {
      live = reading;
      const settings = source.settings();
      calmSetting = settings.calmEffects;
      muteSound = settings.muteEffectsSound;
      if (query !== null) reducedMotion = query.matches;
      calm = calmFlag(reducedMotion, calmSetting);
      const key = wantedScreen(mode, source.classification());
      if (win === null) return;
      if (key === null) {
        destroyScreen();
        return;
      }

      const doc = win.document;
      const nowMs = win.performance.now();
      const current = screen;
      if (
        current === null ||
        current.key !== key ||
        current.watched.some((element) => !element.isConnected)
      ) {
        destroyScreen();
        mountFound(doc, lookUp(key, doc), nowMs);
      } else if (current.key !== 'viewport' && nowMs - current.lookedUpAtMs >= LOOKUP_RETRY_MS) {
        // A Short scrolled away or a replaced feed can leave the old element connected, so
        // the player and the Feed_Region are checked again every second as well.
        const next = lookUp(key, doc);
        if (sameElements(current.watched, watchedOf(next))) {
          found = next;
          screen = { ...current, lookedUpAtMs: nowMs };
        } else {
          destroyScreen();
          mountFound(doc, next, nowMs);
        }
      }

      if (failed || screen === null || screen.handle === null) return;
      if (reading.stage === 0 && lastIdle) return;
      refresh(doc);
      wake();
    } catch {
      fail();
    }
  };

  try {
    live = source.current();
    if (win !== null && typeof win.matchMedia === 'function') {
      const list = win.matchMedia(REDUCED_MOTION_QUERY);
      const onChange = (): void => {
        if (disposed || failed) return;
        try {
          reducedMotion = list.matches;
          calm = calmFlag(reducedMotion, calmSetting);
          if (!lastIdle) wake();
        } catch {
          fail();
        }
      };
      list.addEventListener('change', onChange);
      query = list;
      reducedMotion = list.matches;
      removeQueryListener = () => list.removeEventListener('change', onChange);
    }
    unsubscribe = source.subscribe(update);
  } catch {
    fail();
  }

  return () => {
    if (disposed) return;
    disposed = true;
    quietly(unsubscribe);
    quietly(removeQueryListener);
    destroyScreen();
  };
};
