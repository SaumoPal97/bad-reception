import type { Classification, Mode } from '../../intent';
import { mountPhoneRenderer } from '../phone/renderer';
import { mountTvRenderer } from '../tv/renderer';
import { calmFlag } from './calm';
import { TREATMENT_Z_INDEX, mountDevice, type DeviceHandle } from './device';
import { browserRenderEnv } from './dom';
import { modelFrame, modelUse, startModel, type EffectsModel } from './effects-model';
import { HANDSET_SCREEN_LIMITS } from './frame-layout';
import type { Box } from './layout';
import type { SignalReading } from './reading';
import type { ReadingSource } from './reading-source';
import type { FrameInput, RendererHandle } from './renderer-types';
import {
  YOUTUBE_PLAYER_Z_INDEX,
  findFeed,
  findFeedImages,
  findMainColumn,
  findYouTubePlayer,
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

/** The Device options of `createEffectsHook` (device-frame Requirement 10.1). */
export interface EffectsHookOptions {
  /** Draw the TV_Cabinet or Handset around the window. Default true. */
  readonly windowFrame?: boolean;
  /** Block the site at a displayed zero with no Burst. Default true. */
  readonly offAirBlock?: boolean;
}

/** The media query behind the Calm_Flag's first input (Requirement 5.1). */
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** How long a missing element waits before it is looked up again (Requirement 14.6). */
const LOOKUP_RETRY_MS = 1000;

/** The Seed used only when no `crypto.getRandomValues` is available. */
const FALLBACK_SEED = 0x2545f491;

/**
 * The Screen set the Effects want: on YouTube the Whole_Screen_Treatment, plus the
 * Player_Screen on `watch` or `shorts`; on a social site the phone treatment.
 */
type ScreenKey = 'watch' | 'shorts' | 'viewport' | 'feed-x' | 'feed-instagram';

/** The elements found for the Player_Screen on `watch` or `shorts`. */
interface PlayerFound {
  readonly key: 'watch' | 'shorts';
  readonly player: YouTubeElements | null;
}

/** The Whole_Screen_Treatment alone needs no page element. */
interface ViewportFound {
  readonly key: 'viewport';
}

/** The Feed_Region of a social site, used for the image reveal only. */
interface FeedFound {
  readonly key: 'feed-x' | 'feed-instagram';
  readonly feed: HTMLElement | null;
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
  /** Null only when no renderer could be mounted. */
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
      return { key };
    case 'feed-x':
    case 'feed-instagram':
      return { key, feed: findFeed(doc, key === 'feed-x' ? 'x' : 'instagram') };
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

/** One handle over several renderers: `wake` and `destroy` reach every one. */
function combined(handles: readonly RendererHandle[]): RendererHandle {
  return {
    wake: () => handles.forEach((h) => h.wake()),
    destroy: () => handles.forEach((h) => quietly(() => h.destroy())),
  };
}

/**
 * Builds an Effects_Hook. `windowFrame` and `offAirBlock` default to true; the content
 * scripts use `mountEffects`, which is this hook with the defaults (device-frame 10.1).
 *
 * Invariants:
 * - chooses one Seed per call from `crypto.getRandomValues` (a fixed Seed only when that
 *   is missing) and starts one Effects_Model with `startModel()`, so one Visit lasts as
 *   long as the content script and in-page navigation never starts a new one; the model is
 *   advanced only by the renderers' `frame` and by counted uses (Requirements 6.5, 9.8);
 * - subscribes to the Reading_Source exactly once; on each notification it stores the
 *   reading as the Live_Reading, stores `settings().muteEffectsSound`, and recomputes the
 *   Calm_Flag as `calmFlag(prefers-reduced-motion matches, settings().calmEffects)`; a
 *   `change` listener on the media query updates it between notifications (Requirements
 *   5.1, 5.2, 26.3, 26.6);
 * - while the Classification's intent is `untracked` no Device and no renderer exist
 *   (26.4); otherwise one Device (`mountDevice`, the TV_Cabinet in Mode `tv`, the Handset
 *   in Mode `phone`) frames the window at every signal (device-frame 4.1); the Handset gets
 *   the site's Screen width limits and `findMainColumn` for its Main_Column (device-frame
 *   task 30);
 * - Mode `tv`: on every YouTube page a Whole_Screen_Treatment (`mountTvRenderer` with no
 *   Picture_Source, fitted to `device.screen()`, z-index TREATMENT_Z_INDEX); on `watch` and
 *   `shorts` the player renderer too, inside the player at z-index 11 under its controls,
 *   when a player is found (device-frame 5.1, 5.2). Mode `phone`: the Phone_Renderer with
 *   `screen: () => device.screen()` and no avoid boxes, so it covers the whole Screen; the
 *   Feed_Region is looked up only for the image reveal (device-frame 5.3);
 * - elements are found only through the Selector_Module. They are looked up again when the
 *   Screen changes or a found element leaves the document, and on the player and
 *   Feed_Region Screens also on the first notification at least 1000 ms after the last
 *   lookup; the renderers are rebuilt only when that lookup finds a different element;
 * - each renderer's `frame(t)` runs `modelFrame` on the Live_Reading, passes the Displayed
 *   Reading, its phase and `showControl` to the Device, and returns the reading with
 *   `showControl` false while the window frame is on (the Device's own controls replace
 *   the renderers'); each notification also gives the Device a `modelFrame` view at the
 *   current time without advancing the model, so the frame and the off-air block follow
 *   the signal while the renderers are idle; uses of the Device's controls run `modelUse`
 *   and wake the renderers (9.7);
 * - the hook's own work, any renderer error and any Device error are guarded: the first
 *   throw destroys every renderer and the Device (which lifts any block), and nothing is
 *   mounted again until the next page load, with no uncaught error and no console output
 *   (14.7);
 * - with no DOM (no `window` or `document`, as in Node tests) it still subscribes and
 *   tracks the reading and settings, but mounts nothing, touches no page and throws
 *   nothing;
 * - never touches the `chrome` global, a timer or storage; adds no Host_DOM node itself
 *   (the renderers and the Device add only their own Shadow_Hosts);
 * - always returns a cleanup that unsubscribes, removes the media-query listener and
 *   destroys every renderer and the Device; calling it again does nothing (26.5).
 */
export function createEffectsHook(options: EffectsHookOptions = {}): EffectsHook {
  const windowFrame = options.windowFrame ?? true;
  const offAirBlock = options.offAirBlock ?? true;

  return (mode, source) => {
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
    let device: DeviceHandle | null = null;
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

    const destroyDevice = (): void => {
      const current = device;
      device = null;
      if (current !== null) quietly(() => current.destroy());
    };

    const fail = (): void => {
      failed = true;
      destroyScreen();
      destroyDevice();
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
      device?.update({
        reading: step.reading,
        phase: step.phase,
        showControl: step.showControl,
        blockEnabled: offAirBlock,
      });
      return {
        reading: step.reading,
        calm,
        muteSound,
        showControl: windowFrame ? false : step.showControl,
        idle: step.idle,
      };
    };

    const onUse = (nowMs: number): void => {
      model = modelUse(model, nowMs);
      lastIdle = false;
      wake();
    };

    const onError = (): void => fail();

    const deviceScreen = (): Box | null => device?.screen() ?? null;

    const mountRenderer = (doc: Document, next: Found): RendererHandle | null => {
      if (win === null) return null;
      const env = browserRenderEnv(win);
      const common = { frame, onUse, seed, env, onError };
      switch (next.key) {
        case 'watch':
        case 'shorts':
        case 'viewport': {
          const handles: RendererHandle[] = [];
          if (isPlayerFound(next) && next.player !== null) {
            const player = next.player;
            handles.push(
              mountTvRenderer({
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
              }),
            );
          }
          if (failed) return combined(handles);
          handles.push(
            mountTvRenderer({
              ...common,
              mount: doc.documentElement,
              picture: null,
              screen: deviceScreen,
              avoid: () => [],
              zIndex: TREATMENT_Z_INDEX,
            }),
          );
          return combined(handles);
        }
        case 'feed-x':
        case 'feed-instagram':
          return mountPhoneRenderer({
            ...common,
            mount: doc.documentElement,
            feed: next.feed,
            images: findFeedImages,
            screen: deviceScreen,
            avoid: () => [],
            zIndex: TREATMENT_Z_INDEX,
          });
      }
    };

    const mountFound = (doc: Document, next: Found, nowMs: number): void => {
      const handle = mountRenderer(doc, next);
      if (failed) {
        // A renderer failed while it was built; nothing is mounted until the next page load.
        if (handle !== null) quietly(() => handle.destroy());
        return;
      }
      found = next;
      screen = { key: next.key, handle, watched: watchedOf(next), lookedUpAtMs: nowMs };
      lastIdle = false;
    };

    const ensureDevice = (key: ScreenKey): void => {
      if (win === null || device !== null || failed) return;
      const doc = win.document;
      const site = key === 'feed-x' ? 'x' : 'instagram';
      device = mountDevice(win, {
        kind: mode,
        windowFrame,
        offAirBlock,
        onUse,
        onError,
        calm: () => calm,
        // The Handset goes over the site's Main_Column (device-frame task 30).
        handset:
          mode === 'phone'
            ? { limits: HANDSET_SCREEN_LIMITS[site], column: () => findMainColumn(doc, site) }
            : undefined,
      });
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
          destroyDevice();
          return;
        }

        ensureDevice(key);
        if (failed) return;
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
        if (failed) return;

        // The Device follows the signal even while the renderers are idle. The model is not
        // advanced here, so only the renderers' frames move the Displayed_Reading.
        const view = modelFrame(model, reading, nowMs);
        device?.update({
          reading: view.reading,
          phase: view.phase,
          showControl: view.showControl,
          blockEnabled: offAirBlock,
        });

        if (failed || screen === null || screen.handle === null) return;
        if (reading.stage === 0 && lastIdle) return;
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
      destroyDevice();
    };
  };
}

/** The Effects_Hook the content scripts use: the Device with the window frame and the block on. */
export const mountEffects: EffectsHook = createEffectsHook();
