/**
 * The try-it page's entry module: the only module that reads `location`, `matchMedia` and
 * `crypto` (Requirement 21.6). It parses the URL once, builds the page, starts the
 * Broadcast and the Sample_Feed, creates the page controller, mounts the phone renderer at
 * once and the TV renderer once the Broadcast's Picture_Source is chosen, and runs the
 * page frame loop.
 *
 * It never writes the URL, sets no timer, calls `focus()` on nothing and logs nothing.
 * Every listener runs inside the page's error guard and every promise rejection is
 * caught, so no error escapes (Requirement 20.4). A failure in the page's own code stops
 * the page loop quietly; the renderers keep their own loops and guards.
 */

import { browserRenderEnv, createErrorGuard, startFrameLoop, type FrameLoop } from '../content/shared/dom';
import type { Box } from '../content/shared/layout';
import type { RendererHandle } from '../content/shared/renderer-types';
import { mountPhoneRenderer } from '../content/phone/renderer';
import { mountTvRenderer } from '../content/tv/renderer';
import { startBroadcast, type Broadcast } from './broadcast';
import { mountPhone, mountTv, pickSeeds, type DeviceInputs } from './devices';
import { buildSampleFeed } from './feed';
import { parseOptions } from './options';
import { buildPage, type PageHandlers } from './page';
import { createPageController, type PageController } from './page-controller';

/** The reduced-motion query, or null when `matchMedia` is missing or throws. */
function reducedMotionQuery(): MediaQueryList | null {
  try {
    return typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  } catch {
    return null;
  }
}

/** The query string, read once; "" when `location` cannot be read. */
function readSearch(): string {
  try {
    return typeof location === 'undefined' ? '' : location.search;
  } catch {
    return '';
  }
}

function start(): void {
  const win = window;
  const doc = document;
  const env = browserRenderEnv(win);

  // 1. Options and the reduced-motion match, before anything is drawn.
  const options = parseOptions(readSearch());
  const query = reducedMotionQuery();

  // 2. Seeds.
  const seeds = pickSeeds(globalThis.crypto);

  // The page's error guard. A throw in the page's own code stops the page loop.
  let loop: FrameLoop | null = null;
  const guard = createErrorGuard(() => loop?.stop());

  const handles: RendererHandle[] = [];
  const ref: { controller: PageController | null } = { controller: null };

  const handlers: PageHandlers = {
    onSlider: guard.wrap((value: number) => ref.controller?.onSlider(value)),
    onDecay: guard.wrap(() => ref.controller?.onDecay()),
    onCalm: guard.wrap((checked: boolean) => ref.controller?.onCalm(checked)),
    onSound: guard.wrap((checked: boolean) => ref.controller?.onSound(checked)),
  };

  // 3. The page, the Broadcast and the Sample_Feed.
  const nodes = buildPage(doc, options.mode, options.calm, handlers);
  const broadcast: Broadcast | null =
    nodes.pictureSlot !== null ? startBroadcast(doc, nodes.pictureSlot) : null;
  const feed = nodes.phoneScreen !== null ? buildSampleFeed(doc) : null;
  if (feed !== null) nodes.phoneScreen?.append(feed.region);

  // 4. The controller.
  const controller = createPageController({
    options,
    reducedMotion: query?.matches ?? false,
    env,
    writer: nodes,
    broadcast,
    handles: () => handles,
    requestStep: () => loop?.wake(),
  });
  ref.controller = controller;

  // While the Signal_Panel is fixed at the bottom (narrow layout), no renderer control or
  // layer goes under it.
  const avoid = (): readonly Box[] => {
    if (!nodes.panelIsFixed()) return [];
    const r = nodes.signalPanel.getBoundingClientRect();
    return [{ left: r.left, top: r.top, width: r.width, height: r.height }];
  };

  const inputs: DeviceInputs = {
    view: (nowMs) => controller.viewFor(nowMs),
    env,
    seeds,
    avoid,
  };

  // 5. The renderers: the phone at once, the TV once its Picture_Source is chosen.
  if (feed !== null && nodes.phoneScreen !== null) {
    const phone = mountPhone(
      mountPhoneRenderer,
      { phoneScreen: nodes.phoneScreen, feed: feed.region, photos: feed.photos },
      inputs,
      guard.wrap(() => nodes.showFailure('phone')),
    );
    handles.push(phone.handle);
  }

  if (broadcast !== null && nodes.tvScreen !== null) {
    const tvScreen = nodes.tvScreen;
    broadcast.ready
      .then(
        guard.wrap(() => {
          const tv = mountTv(
            mountTvRenderer,
            { tvScreen, pictureSlot: nodes.pictureSlot, picture: broadcast.picture() },
            inputs,
            guard.wrap(() => nodes.showFailure('tv')),
          );
          handles.push(tv.handle);
        }),
      )
      .catch(() => undefined);
  }

  // 6. The page frame loop.
  loop = startFrameLoop(env, (nowMs) => controller.step(nowMs), guard);

  // 7. Listeners.
  doc.addEventListener(
    'visibilitychange',
    guard.wrap(() => {
      if (doc.visibilityState !== 'visible') controller.onHidden();
    }),
    { passive: true },
  );

  if (query !== null) {
    query.addEventListener(
      'change',
      guard.wrap(() => controller.onReducedMotion(query.matches)),
    );
  }

  // 8. Layout: the headline scale, the space under a fixed Signal_Panel, and the renderers'
  // fit, on every size change.
  let panelHeight = '';
  const relayout = guard.wrap(() => {
    nodes.drawHeadline();
    const next = nodes.panelIsFixed()
      ? `${String(Math.ceil(nodes.signalPanel.getBoundingClientRect().height))}px`
      : '';
    if (next !== panelHeight) {
      panelHeight = next;
      if (next === '') doc.documentElement.style.removeProperty('--panel-height');
      else doc.documentElement.style.setProperty('--panel-height', next);
    }
    for (const handle of handles) handle.wake();
  });
  relayout();
  if (typeof win.ResizeObserver === 'function') {
    const observer = new win.ResizeObserver(() => relayout());
    observer.observe(nodes.devices);
    observer.observe(nodes.signalPanel);
  }
  win.addEventListener('resize', relayout, { passive: true });
}

try {
  start();
} catch {
  // The static page (headline, sentence, How_It_Works, Install_Steps) still shows.
}
