/**
 * The Selector_Module: every lookup of a host page element, and every selector string, for
 * YouTube, x.com, twitter.com and instagram.com, so a markup change is a one-file fix.
 *
 * Read-only. The lookups only call `querySelector`, `querySelectorAll`,
 * `getBoundingClientRect` and `isConnected`, and read `clientWidth`/`clientHeight` of the
 * document element; they never change a Host_DOM node. Every function catches its own
 * errors and returns `null` or an empty list, with no console output (Requirement 14.4).
 * Nothing runs at import, so the module imports cleanly in Node, where `pickLargestVisible`
 * is tested.
 *
 * Selectors are tried in the design's order. Fallbacks added beyond the design's table are
 * marked "Addition" below. None of the selectors could be checked against the live sites
 * while writing this module; the browser check is where they are confirmed.
 */

import type { Box } from './layout';

/**
 * The z-index of the TV Shadow_Host inside the YouTube player. YouTube's
 * `.html5-video-container` sits at z-index 10 and its captions and Player_Controls stack
 * above 11, so the effects sit above the video and below the controls (Requirement 15.2).
 * The host goes right after the video container (`YouTubeElements.videoContainer`).
 */
export const YOUTUBE_PLAYER_Z_INDEX = 11;

/**
 * The z-index of the fixed Viewport_Screen Shadow_Host: above YouTube's page content and
 * below its masthead (2020) and popup menus (2200).
 */
export const VIEWPORT_SCREEN_Z_INDEX = 2000;

/** The smallest feed image, in CSS px on each side, that is revealed (Requirement 21.1). */
export const FEED_IMAGE_MIN_PX = 64;

/**
 * A navigation candidate covering more than this share of the viewport's area is dropped.
 * A real navigation bar never does, and cutting such a box away would leave no feed.
 * Addition to the design.
 */
const NAVIGATION_MAX_VIEWPORT_SHARE = 0.5;

/** How close to the viewport's top or bottom edge, in CSS px, a tab bar must sit. */
const EDGE_TOLERANCE_PX = 1;

// --- Selector table (design: shared/selectors.ts) ----------------------------------------

const WATCH_PLAYER = ['#movie_player', 'ytd-player .html5-video-player', '.html5-video-player'];

/** Before the last Shorts fallback: any player, ranked by its largest visible video. */
const SHORTS_PLAYER = ['ytd-reel-video-renderer[is-active] .html5-video-player', '#shorts-player'];
const ANY_PLAYER = '.html5-video-player';

const VIDEO = ['video.html5-main-video', 'video'];

const VIDEO_CONTAINER = '.html5-video-container';

const PLAYER_CONTROLS = [
  '.ytp-chrome-bottom',
  '.ytp-chrome-top',
  '.ytp-paid-content-overlay',
  '.ytp-ce-element',
];

/**
 * Addition: the Shorts action buttons (like, comment, share) of the active Short. Looked up
 * in the whole document, since they sit beside or over the player rather than inside it.
 */
const SHORTS_CONTROLS = ['ytd-reel-video-renderer[is-active] #actions'];

const MASTHEAD = ['#masthead-container', 'ytd-masthead'];

const GUIDE = ['tp-yt-app-drawer#guide[opened]', 'ytd-mini-guide-renderer'];

const X_FEED = [
  '[data-testid="primaryColumn"]',
  'main[role="main"] section[role="region"]',
  'main[role="main"]',
];

/** Addition: `[data-testid="AppTabBar"]`, the side tab bar, in case the banner changes. */
const X_NAVIGATION = [
  'header[role="banner"]',
  'nav[role="navigation"]',
  '[data-testid="BottomBar"]',
  '[data-testid="AppTabBar"]',
];

const INSTAGRAM_FEED = ['main[role="main"] > div', 'main[role="main"]', 'main'];

const INSTAGRAM_NAVIGATION = ['nav', 'div[role="navigation"]'];

/** Only kept when it touches the viewport's top or bottom edge (the mobile tab bar). */
const INSTAGRAM_EDGE_TABLIST = '[role="tablist"]';

const FEED_IMAGE = 'img';

/**
 * The Main_Column (device-frame task 30), as the operator measured it on the real sites:
 * Instagram home posts are `main article` (470 px wide), Reels show one `main video`
 * (406 px wide, centred), and X's column is the primary column (600 px wide).
 */
const INSTAGRAM_COLUMN_POST = 'main article';
const INSTAGRAM_COLUMN_VIDEO = 'main video';
const X_COLUMN = '[data-testid="primaryColumn"]';

// --- Pure picking ---------------------------------------------------------------------------

/** One element offered to `pickLargestVisible`: its box and whether it is in the document. */
export interface Candidate {
  readonly box: Box;
  readonly connected: boolean;
}

/** True when every field and both far edges are finite and the box has a positive area. */
function isNonEmpty(box: Box): boolean {
  return (
    Number.isFinite(box.left) &&
    Number.isFinite(box.top) &&
    Number.isFinite(box.width) &&
    Number.isFinite(box.height) &&
    box.width > 0 &&
    box.height > 0 &&
    Number.isFinite(box.left + box.width) &&
    Number.isFinite(box.top + box.height)
  );
}

/** The area of `box` inside `viewport`; 0 when they do not overlap or the viewport is broken. */
function visibleArea(box: Box, viewport: Box): number {
  if (!isNonEmpty(box) || !isNonEmpty(viewport)) return 0;
  const width =
    Math.min(box.left + box.width, viewport.left + viewport.width) -
    Math.max(box.left, viewport.left);
  const height =
    Math.min(box.top + box.height, viewport.top + viewport.height) -
    Math.max(box.top, viewport.top);
  return width > 0 && height > 0 ? width * height : 0;
}

/**
 * The candidate with the largest box area inside the viewport.
 *
 * Invariants:
 * - Only candidates that are connected and have a non-empty box (finite position and size,
 *   positive width and height, finite far edges) are eligible.
 * - Returns `null` exactly when no candidate is eligible. An eligible candidate wholly
 *   outside the viewport counts with area 0 and can still be returned.
 * - Otherwise returns an eligible candidate whose area inside the viewport is at least that
 *   of every other eligible candidate, the earliest in the list on a tie (Requirement 14.3).
 *   With an empty or broken viewport every area is 0, so that is the first eligible one.
 * - Returns one of the given objects itself, never a copy. Pure: reads no DOM, clock or
 *   random source, never mutates its inputs, and never throws.
 */
export function pickLargestVisible<T extends Candidate>(
  candidates: readonly T[],
  viewport: Box,
): T | null {
  try {
    let best: T | null = null;
    let bestArea = -1;
    for (const candidate of candidates) {
      if (!candidate.connected || !isNonEmpty(candidate.box)) continue;
      const area = visibleArea(candidate.box, viewport);
      if (area > bestArea) {
        best = candidate;
        bestArea = area;
      }
    }
    return best;
  } catch {
    return null;
  }
}

/**
 * The Main_Column's box from the page's candidates (device-frame Requirement 12.1).
 *
 * Invariants:
 * - Returns the box of the first post, in list order, that is connected, has a non-empty
 *   box and overlaps the viewport with a positive area.
 * - Otherwise the box of `pickLargestVisible(videos, viewport)` when that overlaps the
 *   viewport with a positive area.
 * - Otherwise, or on any error, null. Returns a candidate's own box, never a copy. Pure:
 *   reads no DOM, clock or random source, never mutates its inputs, and never throws.
 */
export function pickMainColumn(
  posts: readonly Candidate[],
  videos: readonly Candidate[],
  viewport: Box,
): Box | null {
  try {
    for (const post of posts) {
      if (post.connected && isNonEmpty(post.box) && visibleArea(post.box, viewport) > 0) {
        return post.box;
      }
    }
    const video = pickLargestVisible(videos, viewport);
    return video !== null && visibleArea(video.box, viewport) > 0 ? video.box : null;
  } catch {
    return null;
  }
}

// --- DOM helpers (read only) ----------------------------------------------------------------

/** An element with its box, for `pickLargestVisible`. */
interface ElementCandidate<E extends Element> extends Candidate {
  readonly element: E;
}

/** A player's best video, for ranking Shorts players. */
interface RankedVideo extends ElementCandidate<HTMLVideoElement> {
  readonly player: HTMLElement;
}

function boxOf(element: Element): Box {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

function candidateOf<E extends Element>(element: E): ElementCandidate<E> {
  return { element, box: boxOf(element), connected: element.isConnected };
}

/** True when the element is in the document and has a non-empty box. */
function isShown(element: Element): boolean {
  return element.isConnected && isNonEmpty(boxOf(element));
}

/** The layout viewport in viewport coordinates, from the document element's client size. */
function viewportOf(doc: Document): Box {
  const root = doc.documentElement;
  return { left: 0, top: 0, width: root.clientWidth, height: root.clientHeight };
}

/** The element's realm's constructors, so `instanceof` works for any document. */
function viewOf(element: Element): (Window & typeof globalThis) | null {
  return element.ownerDocument.defaultView;
}

function isHtmlElement(element: Element): element is HTMLElement {
  const view = viewOf(element);
  return view !== null && element instanceof view.HTMLElement;
}

function isVideo(element: Element): element is HTMLVideoElement {
  const view = viewOf(element);
  return view !== null && element instanceof view.HTMLVideoElement;
}

function isImage(element: Element): element is HTMLImageElement {
  const view = viewOf(element);
  return view !== null && element instanceof view.HTMLImageElement;
}

/** Every HTML element matching the selector under `root`, in document order. */
function htmlMatches(root: ParentNode, selector: string): HTMLElement[] {
  return Array.from(root.querySelectorAll(selector)).filter(isHtmlElement);
}

/** The first shown HTML element of the first selector that has one (Requirement 14.2). */
function firstShown(root: ParentNode, selectors: readonly string[]): HTMLElement | null {
  for (const selector of selectors) {
    for (const element of htmlMatches(root, selector)) {
      if (isShown(element)) return element;
    }
  }
  return null;
}

/** Every shown HTML element matching any selector, in selector order, each once. */
function allShown(root: ParentNode, selectors: readonly string[]): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (const selector of selectors) {
    for (const element of htmlMatches(root, selector)) {
      if (!found.includes(element) && isShown(element)) found.push(element);
    }
  }
  return found;
}

/** Every connected HTML element matching any selector, each once, whatever its box. */
function allConnected(root: ParentNode, selectors: readonly string[]): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (const selector of selectors) {
    for (const element of htmlMatches(root, selector)) {
      if (!found.includes(element) && element.isConnected) found.push(element);
    }
  }
  return found;
}

/** The largest visible video inside the player, by the video selectors in order. */
function videoIn(player: HTMLElement, viewport: Box): HTMLVideoElement | null {
  for (const selector of VIDEO) {
    const videos = Array.from(player.querySelectorAll(selector)).filter(isVideo);
    const best = pickLargestVisible(videos.map(candidateOf), viewport);
    if (best !== null) return best.element;
  }
  return null;
}

/** The player's video container, preferring a direct child (the renderer inserts after it). */
function videoContainerIn(player: HTMLElement): HTMLElement | null {
  const containers = htmlMatches(player, VIDEO_CONTAINER).filter((el) => el.isConnected);
  return containers.find((el) => el.parentElement === player) ?? containers[0] ?? null;
}

function elementsFor(
  doc: Document,
  player: HTMLElement,
  video: HTMLVideoElement,
  surface: 'watch' | 'shorts',
): YouTubeElements {
  const controls = allConnected(player, PLAYER_CONTROLS);
  if (surface === 'shorts') {
    for (const element of allConnected(doc, SHORTS_CONTROLS)) {
      if (!controls.includes(element)) controls.push(element);
    }
  }
  return { player, video, videoContainer: videoContainerIn(player), controls };
}

// --- YouTube --------------------------------------------------------------------------------

/** The YouTube Player_Screen elements. */
export interface YouTubeElements {
  /** The Mount_Point: the element YouTube makes fullscreen. */
  readonly player: HTMLElement;
  /** The Picture_Source. */
  readonly video: HTMLVideoElement;
  /** Insert the Shadow_Host right after this; null means append to the player. */
  readonly videoContainer: HTMLElement | null;
  /** The Player_Controls, whose boxes the Antenna_Control avoids. */
  readonly controls: readonly HTMLElement[];
}

/**
 * Finds the YouTube player, its video, its video container and its Player_Controls.
 *
 * Players are tried selector by selector and, within a selector, in document order. A
 * player counts only when it is connected, has a non-empty box and holds a video found by
 * `video.html5-main-video`, then any `video`, each by `pickLargestVisible`; otherwise the
 * next player is tried. On `shorts`, after the two Shorts selectors, every
 * `.html5-video-player` is ranked by its own best video and the one holding the largest
 * visible video wins.
 *
 * Invariants:
 * - Returns `null` when no player with a video is found, or on any error; never throws and
 *   writes nothing to the console (Requirement 14.4).
 * - When not null: `player` and `video` are connected with non-empty boxes, and `video` is
 *   inside `player`; `videoContainer` is null or a connected `.html5-video-container`
 *   inside `player`, a direct child when there is one; `controls` are connected, each once,
 *   inside `player` (plus, on `shorts`, the active Short's action buttons), and may have
 *   empty boxes, which the layout functions ignore.
 * - Reads the Host_DOM only.
 */
export function findYouTubePlayer(
  doc: Document,
  surface: 'watch' | 'shorts',
): YouTubeElements | null {
  try {
    const viewport = viewportOf(doc);
    const selectors = surface === 'shorts' ? SHORTS_PLAYER : WATCH_PLAYER;
    for (const selector of selectors) {
      for (const player of htmlMatches(doc, selector)) {
        if (!isShown(player)) continue;
        const video = videoIn(player, viewport);
        if (video !== null) return elementsFor(doc, player, video, surface);
      }
    }
    if (surface === 'shorts') {
      const ranked: RankedVideo[] = [];
      for (const player of htmlMatches(doc, ANY_PLAYER)) {
        if (!isShown(player)) continue;
        const video = videoIn(player, viewport);
        if (video !== null) ranked.push({ ...candidateOf(video), player });
      }
      const best = pickLargestVisible(ranked, viewport);
      if (best !== null) return elementsFor(doc, best.player, best.element, surface);
    }
    return null;
  } catch {
    return null;
  }
}

/** The YouTube masthead and side guide, which the Viewport_Screen leaves uncovered. */
export interface YouTubeChrome {
  readonly masthead: HTMLElement | null;
  readonly guide: HTMLElement | null;
}

/**
 * Finds the YouTube masthead and side guide, for `viewportScreenBox`.
 *
 * Each is the first connected element with a non-empty box among its selectors: the
 * masthead `#masthead-container`, then `ytd-masthead`; the guide an opened
 * `tp-yt-app-drawer#guide`, then `ytd-mini-guide-renderer`. A hidden mini guide has an empty
 * box, so it is only returned while visible.
 *
 * Invariants:
 * - Each field is null when nothing matches, or both are null on any error; never throws
 *   and writes nothing to the console (Requirement 14.4).
 * - A returned element is connected and had a non-empty box when looked up.
 * - Reads the Host_DOM only.
 */
export function findYouTubeChrome(doc: Document): YouTubeChrome {
  try {
    return { masthead: firstShown(doc, MASTHEAD), guide: firstShown(doc, GUIDE) };
  } catch {
    return { masthead: null, guide: null };
  }
}

// --- Social sites ---------------------------------------------------------------------------

/**
 * Finds the Feed_Region on x.com and twitter.com (`x`) or instagram.com (`instagram`).
 *
 * X: `[data-testid="primaryColumn"]`, then `main[role="main"] section[role="region"]`, then
 * `main[role="main"]`. Instagram: `main[role="main"] > div`, then `main[role="main"]`, then
 * `main`.
 *
 * Invariants:
 * - Returns the first match, selector by selector and then in document order, that is
 *   connected and has a non-empty box (Requirement 14.2); `null` when none does or on any
 *   error. Never throws and writes nothing to the console (Requirement 14.4).
 * - Reads the Host_DOM only.
 */
export function findFeed(doc: Document, site: 'x' | 'instagram'): HTMLElement | null {
  try {
    return firstShown(doc, site === 'x' ? X_FEED : INSTAGRAM_FEED);
  } catch {
    return null;
  }
}

/**
 * Finds the Navigation_Elements on x.com and twitter.com (`x`) or instagram.com
 * (`instagram`), whose boxes no phone layer may cover.
 *
 * X: `header[role="banner"]`, `nav[role="navigation"]`, `[data-testid="BottomBar"]` and
 * `[data-testid="AppTabBar"]`. Instagram: `nav`, `div[role="navigation"]` and any
 * `[role="tablist"]` touching the viewport's top or bottom edge (the mobile tab bar).
 *
 * Invariants:
 * - Returns every match of every selector that is connected and has a non-empty box, in
 *   selector order and then document order, each element once.
 * - Drops any match covering more than half the viewport's area, since cutting it away
 *   would leave no feed (addition to the design).
 * - Returns an empty list when nothing matches or on any error; never throws and writes
 *   nothing to the console (Requirement 14.4).
 * - Reads the Host_DOM only.
 */
export function findNavigation(doc: Document, site: 'x' | 'instagram'): readonly HTMLElement[] {
  try {
    const viewport = viewportOf(doc);
    const found = allShown(doc, site === 'x' ? X_NAVIGATION : INSTAGRAM_NAVIGATION);
    if (site === 'instagram') {
      const bottom = viewport.top + viewport.height;
      for (const tablist of allShown(doc, [INSTAGRAM_EDGE_TABLIST])) {
        const box = boxOf(tablist);
        const atEdge =
          box.top <= viewport.top + EDGE_TOLERANCE_PX ||
          box.top + box.height >= bottom - EDGE_TOLERANCE_PX;
        if (atEdge && !found.includes(tablist)) found.push(tablist);
      }
    }
    const maxArea = NAVIGATION_MAX_VIEWPORT_SHARE * viewport.width * viewport.height;
    if (!(maxArea > 0)) return found;
    return found.filter((element) => visibleArea(boxOf(element), viewport) <= maxArea);
  } catch {
    return [];
  }
}

/**
 * Finds the Main_Column on instagram.com (`instagram`) or x.com and twitter.com (`x`), the
 * box the Handset is centred on (device-frame Requirement 12.1).
 *
 * Instagram: the first `main article` in the viewport (a home feed post), else the largest
 * visible `main video` (Reels). X: the first `[data-testid="primaryColumn"]` in the
 * viewport. Both through `pickMainColumn`.
 *
 * Invariants:
 * - Returns a box in viewport coordinates, or null when nothing matches or on any error;
 *   never throws and writes nothing to the console (Requirement 14.4).
 * - Reads the Host_DOM only, so the Device can call it every 250 ms.
 */
export function findMainColumn(doc: Document, site: 'x' | 'instagram'): Box | null {
  try {
    const viewport = viewportOf(doc);
    if (site === 'x') {
      return pickMainColumn(htmlMatches(doc, X_COLUMN).map(candidateOf), [], viewport);
    }
    const posts = htmlMatches(doc, INSTAGRAM_COLUMN_POST).map(candidateOf);
    const videos = Array.from(doc.querySelectorAll(INSTAGRAM_COLUMN_VIDEO))
      .filter(isVideo)
      .map(candidateOf);
    return pickMainColumn(posts, videos, viewport);
  } catch {
    return null;
  }
}

/**
 * Finds the images in the Feed_Region to reveal: every `img` inside `feed` whose box is at
 * least `FEED_IMAGE_MIN_PX` × `FEED_IMAGE_MIN_PX` CSS px. The size limit leaves out avatars
 * and icons (40 px and below on X, 32 px in the Instagram feed).
 *
 * Invariants:
 * - Every returned image is inside `feed`, connected, has a finite box at least 64 × 64,
 *   and appears once, in document order.
 * - Returns an empty list when none qualifies, when `feed` is not connected, or on any
 *   error; never throws and writes nothing to the console (Requirement 14.4).
 * - Reads the Host_DOM only, so the Phone_Renderer can call it every frame without changing
 *   the page (Requirement 21.4).
 */
export function findFeedImages(feed: HTMLElement): readonly HTMLImageElement[] {
  try {
    if (!feed.isConnected) return [];
    return Array.from(feed.querySelectorAll(FEED_IMAGE))
      .filter(isImage)
      .filter((image) => {
        if (!image.isConnected) return false;
        const box = boxOf(image);
        return (
          isNonEmpty(box) && box.width >= FEED_IMAGE_MIN_PX && box.height >= FEED_IMAGE_MIN_PX
        );
      });
  } catch {
    return [];
  }
}
