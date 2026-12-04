/**
 * The browser-check fixture: mounts the TV_Renderer or the Phone_Renderer directly on a
 * local page and drives them through `frame` exactly as the Effects_Hook will, with the
 * Effects_Model (`startModel`, `modelFrame`, `modelUse`) and `calmFlag`.
 *
 * The page reads its state from the URL (see `params.ts`) and holds it: the signal stays
 * at the given value (nothing drains or refills it) and calm, mute and the seed stay as
 * given. The model's first frame starts at the live signal, so the Displayed_Reading is
 * already at that value on the first frame, with no slew from 100. Every control writes
 * the state back with `history.replaceState`, so the address bar always reproduces what
 * is shown. Controls that change what is mounted (mode, view, pixel filter, seed) reload
 * the page with the new URL, so each mount starts fresh.
 *
 * Stage 5: a renderer whose first frame is at stage 5 goes straight to the Test_Card
 * (`stepSignOff` with `wasOffAir` null), so `signal=0` opens on the card. With
 * `signoff=1` the first frame is fed signal 1 instead, so the reading then enters stage 5
 * from stage 4 and the Sign_Off plays once before the card. Pressing the stage 5 button
 * from any other stage also plays it.
 *
 * Built with createElement and textContent only. No network requests: every picture is
 * drawn on a canvas, and the video is `captureStream()` of the moving test pattern.
 */

import { calmFlag } from '../../../src/content/shared/calm';
import {
  TREATMENT_Z_INDEX,
  mountDevice,
  type DeviceHandle,
} from '../../../src/content/shared/device';
import { browserRenderEnv } from '../../../src/content/shared/dom';
import { modelFrame, modelUse, startModel } from '../../../src/content/shared/effects-model';
import { HANDSET_SCREEN_LIMITS } from '../../../src/content/shared/frame-layout';
import type { Box } from '../../../src/content/shared/layout';
import { readingForSignal, type SignalReading } from '../../../src/content/shared/reading';
import type { FrameInput, RendererHandle } from '../../../src/content/shared/renderer-types';
import { mountPhoneRenderer } from '../../../src/content/phone/renderer';
import { mountTvRenderer } from '../../../src/content/tv/renderer';
import {
  SAMPLE_POSTS,
  SAMPLE_TILES,
  avatarDataUrl,
  pictureDataUrl,
  type SamplePost,
} from './content';
import {
  STAGE_MIDPOINTS,
  TV_VIEWS,
  clampSignal,
  formatParams,
  parseParams,
  type FixtureParams,
  type TvView,
} from './params';
import { startPattern } from './pattern';

/** The TV host's stacking order inside the player, as on YouTube. */
const PLAYER_Z_INDEX = 11;

/** The stacking order of the fixed hosts (Viewport_Screen and phone). */
const FIXED_Z_INDEX = 10;

/** How long the player view waits for the video's first frame before mounting anyway. */
const FIRST_FRAME_WAIT_MS = 3000;

/** How often the readout in the controls panel is refreshed. */
const READOUT_MS = 250;

/** HTMLMediaElement.HAVE_CURRENT_DATA. */
const HAVE_CURRENT_DATA = 2;

const win = window;
const doc = document;

// ---------------------------------------------------------------------------------------
// DOM helpers
// ---------------------------------------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (className !== undefined) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function boxOf(node: Element): Box {
  const r = node.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/** `box` clipped to the viewport, or null when nothing of it is on screen. */
function clipToViewport(box: Box): Box | null {
  const vw = doc.documentElement.clientWidth || win.innerWidth;
  const vh = doc.documentElement.clientHeight || win.innerHeight;
  const left = Math.max(0, box.left);
  const top = Math.max(0, box.top);
  const right = Math.min(vw, box.left + box.width);
  const bottom = Math.min(vh, box.top + box.height);
  if (!(right > left && bottom > top)) return null;
  return { left, top, width: right - left, height: bottom - top };
}

function requireElement(id: string): HTMLElement {
  const node = doc.getElementById(id);
  if (node === null) throw new Error(`fixture: #${id} is missing from index.html`);
  return node;
}

// ---------------------------------------------------------------------------------------
// State and the frame input
// ---------------------------------------------------------------------------------------

let current: FixtureParams = parseParams(win.location.search);
/** True until the first frame when `signoff=1` asks for the Sign_Off at signal 0. */
let signOffFirstFrame = current.signOff && current.signal === 0;
let model = startModel();
let latest: SignalReading | null = null;
let handle: RendererHandle | null = null;
/** The Device, in the `window` view only. */
let device: DeviceHandle | null = null;
let rendererFailed = false;
const reducedMotion = win.matchMedia('(prefers-reduced-motion: reduce)');

/** Writes the state to the address bar without reloading. */
function writeUrl(): void {
  win.history.replaceState(null, '', `${win.location.pathname}${formatParams(current)}`);
}

/** Writes the state to the address bar and reloads, for changes that need a new mount. */
function reloadWith(next: FixtureParams): void {
  current = next;
  writeUrl();
  win.location.reload();
}

/** The frame input, built exactly as the Effects_Hook builds it. */
function frame(nowMs: number): FrameInput {
  const liveSignal = signOffFirstFrame ? 1 : current.signal;
  signOffFirstFrame = false;
  const out = modelFrame(model, readingForSignal(liveSignal), nowMs);
  model = out.model;
  latest = out.reading;
  device?.update({
    reading: out.reading,
    phase: out.phase,
    showControl: out.showControl,
    blockEnabled: true,
  });
  return {
    reading: out.reading,
    calm: calmFlag(reducedMotion.matches, current.calm),
    muteSound: current.mute,
    // With the Device on, its own controls replace the renderer's, as in the Effects_Hook.
    showControl: device === null ? out.showControl : false,
    idle: out.idle,
  };
}

/** A use of the Antenna_Control or the Raise_Phone_Control. */
function onUse(nowMs: number): void {
  model = modelUse(model, nowMs);
  // A use of the Device's own control must restart a renderer that stopped at idle.
  handle?.wake();
}

function onError(): void {
  rendererFailed = true;
}

function wake(): void {
  handle?.wake();
}

// ---------------------------------------------------------------------------------------
// The effect area
// ---------------------------------------------------------------------------------------

/** The fixture's own video of the test pattern: muted so it may autoplay. */
function patternVideo(canvas: HTMLCanvasElement): HTMLVideoElement {
  const video = el('video', 'picture');
  video.muted = true;
  video.defaultMuted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.srcObject = canvas.captureStream(30);
  void video.play().catch(() => undefined);
  return video;
}

/**
 * Makes a video report `mediaKeys` as set, as a protected (EME) video does, so the
 * TV_Renderer's picture draw fails with 'protected' and the Frame_Fallback shows the live
 * video under the backdrop wash. Test-only: an own property on this one element; the
 * renderer is not changed.
 */
function blockFrames(video: HTMLVideoElement): void {
  Object.defineProperty(video, 'mediaKeys', { configurable: true, get: () => ({}) });
}

/** Resolves once the video has a current frame, or after `timeoutMs`. */
function whenFirstFrame(video: HTMLVideoElement, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    if (video.readyState >= HAVE_CURRENT_DATA) {
      resolve();
      return;
    }
    const done = (): void => resolve();
    video.addEventListener('loadeddata', done, { once: true });
    video.addEventListener('playing', done, { once: true });
    win.setTimeout(done, timeoutMs);
  });
}

/** The fake Player_Controls bar: play/pause and mute for the fixture's own video. */
function playerBar(video: HTMLVideoElement | null, label: string): HTMLElement {
  const bar = el('div', 'player-bar');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', 'Player controls');
  if (video !== null) {
    const play = el('button', undefined, 'Pause');
    play.type = 'button';
    play.addEventListener('click', () => {
      if (video.paused) void video.play().catch(() => undefined);
      else video.pause();
    });
    video.addEventListener('play', () => {
      play.textContent = 'Pause';
    });
    video.addEventListener('pause', () => {
      play.textContent = 'Play';
    });

    const sound = el('button', undefined, 'Unmute');
    sound.type = 'button';
    sound.addEventListener('click', () => {
      video.muted = !video.muted;
    });
    video.addEventListener('volumechange', () => {
      sound.textContent = video.muted ? 'Unmute' : 'Mute';
    });
    bar.append(play, sound);
  }
  bar.append(el('span', 'player-label', label));
  return bar;
}

const VIEW_LABELS: { readonly [K in TvView]: string } = {
  player: 'Video source',
  canvas: 'Canvas source',
  fallback: 'Frame_Fallback (frames blocked)',
  viewport: 'Viewport_Screen',
  window: 'Device around the window',
};

/** The player-style box for the `player`, `canvas` and `fallback` views. */
async function mountPlayer(stage: HTMLElement, view: TvView): Promise<void> {
  stage.className = 'stage-tv';
  const pattern = startPattern(win);
  const screen = el('div', 'tv-player');
  screen.id = 'tv-screen';
  const container = el('div', 'video-container');
  let picture: HTMLVideoElement | HTMLCanvasElement;
  let video: HTMLVideoElement | null = null;
  if (view === 'canvas') {
    pattern.canvas.className = 'picture';
    picture = pattern.canvas;
  } else {
    video = patternVideo(pattern.canvas);
    if (view === 'fallback') blockFrames(video);
    picture = video;
  }
  container.append(picture);
  const bar = playerBar(video, VIEW_LABELS[view]);
  screen.append(container, bar);
  stage.append(screen);

  // Mount once the video has a frame, so the first draw does not fail for want of one.
  if (video !== null) {
    await whenFirstFrame(video, FIRST_FRAME_WAIT_MS);
    // A new frame size or a restart clears any failed draw on the next frame.
    video.addEventListener('playing', wake);
    video.addEventListener('resize', wake);
  }
  handle = mountTvRenderer({
    mount: screen,
    picture,
    insertAfter: container,
    avoid: () => [boxOf(bar)],
    frame,
    onUse,
    seed: current.seed,
    env: browserRenderEnv(win),
    zIndex: PLAYER_Z_INDEX,
    onError,
  });
}

/** A video site's home grid, for the Viewport_Screen view. The site, Tellywick, is made up. */
function mountViewport(stage: HTMLElement): void {
  const screen = buildViewportPage(stage);
  handle = mountTvRenderer({
    mount: doc.documentElement,
    picture: null,
    screen: () => clipToViewport(boxOf(screen)),
    avoid: () => [],
    frame,
    onUse,
    seed: current.seed,
    env: browserRenderEnv(win),
    zIndex: FIXED_Z_INDEX,
    onError,
  });
}

/** Builds the home-grid page and returns its tile grid. */
function buildViewportPage(stage: HTMLElement): HTMLElement {
  stage.className = 'stage-viewport';
  const masthead = el('header', 'masthead');
  const brand = el('div', 'brand');
  brand.append(el('span', 'brand-mark'), el('span', undefined, 'Tellywick'));
  masthead.append(brand, el('div', 'search-box', 'Search'));

  const guide = el('nav', 'guide');
  guide.setAttribute('aria-label', 'Guide');
  ['Home', 'Shorts', 'Subscriptions', 'Library', 'History'].forEach((name, i) => {
    guide.append(el('div', i === 0 ? 'guide-item current' : 'guide-item', name));
  });

  const screen = el('div', 'viewport-grid');
  screen.id = 'tv-screen';
  SAMPLE_TILES.forEach((tile, i) => {
    const card = el('div', 'tile');
    const thumb = el('img', 'tile-thumb');
    thumb.alt = '';
    thumb.width = 320;
    thumb.height = 180;
    thumb.src = pictureDataUrl(doc, tile.picture, 200 + i, 320, 180);
    card.append(
      thumb,
      el('p', 'tile-title', tile.title),
      el('p', 'tile-meta', `${tile.channel} · ${tile.meta}`),
    );
    screen.append(card);
  });
  stage.append(masthead, guide, screen);
  return screen;
}

function postElement(post: SamplePost, index: number): HTMLElement {
  const article = el('article', 'post');
  const avatar = el('img', 'avatar');
  avatar.alt = '';
  avatar.width = 44;
  avatar.height = 44;
  avatar.src = avatarDataUrl(doc, post.name, index);

  const body = el('div', 'post-body');
  const meta = el('div', 'post-meta');
  meta.append(
    el('span', 'post-name', post.name),
    el('span', 'post-handle', post.handle),
    el('span', 'post-age', `· ${post.age}`),
  );
  body.append(meta, el('p', 'post-text', post.text));
  if (post.picture !== null) {
    const image = el('img', 'post-image');
    image.alt = '';
    image.width = 600;
    image.height = 338;
    image.src = pictureDataUrl(doc, post.picture, 100 + index);
    body.append(image);
  }
  const actions = el('div', 'post-actions');
  actions.append(
    el('span', undefined, `Reply ${post.replies}`),
    el('span', undefined, `Repost ${post.reposts}`),
    el('span', undefined, `Like ${post.likes}`),
  );
  body.append(actions);
  article.append(avatar, body);
  return article;
}

/**
 * A social feed column with a top bar and a bottom tab bar, for phone mode. The app,
 * Chatterfen, is made up.
 */
function mountPhone(stage: HTMLElement): void {
  const page = buildPhonePage(stage);
  handle = mountPhoneRenderer({
    mount: doc.documentElement,
    feed: page.feed,
    images: feedImages,
    avoid: () => [boxOf(page.top), boxOf(page.tabs)],
    frame,
    onUse,
    seed: current.seed,
    env: browserRenderEnv(win),
    pixelFilter: current.pixelFilter,
    zIndex: FIXED_Z_INDEX,
    onError,
  });
}

function feedImages(region: HTMLElement): readonly HTMLImageElement[] {
  return Array.from(region.querySelectorAll<HTMLImageElement>('img.post-image'));
}

/** Builds the social feed page and returns its top bar, feed and tab bar. */
function buildPhonePage(stage: HTMLElement): {
  readonly top: HTMLElement;
  readonly feed: HTMLElement;
  readonly tabs: HTMLElement;
} {
  stage.className = 'stage-phone';
  const screen = el('div', 'phone-app');
  screen.id = 'phone-screen';

  const top = el('header', 'phone-top');
  const brand = el('div', 'brand');
  brand.append(el('span', 'brand-mark'), el('span', undefined, 'Chatterfen'));
  const topTabs = el('div', 'phone-tabs-top');
  topTabs.append(el('span', 'current', 'For you'), el('span', undefined, 'Following'));
  top.append(brand, topTabs);

  const feed = el('div', 'phone-feed');
  feed.id = 'feed';
  SAMPLE_POSTS.forEach((post, i) => feed.append(postElement(post, i)));

  const tabs = el('nav', 'phone-tabs');
  tabs.setAttribute('aria-label', 'App navigation');
  ['Home', 'Search', 'Alerts', 'Messages'].forEach((name, i) => {
    tabs.append(el('span', i === 0 ? 'current' : undefined, name));
  });

  screen.append(top, feed, tabs);
  stage.append(screen);
  return { top, feed, tabs };
}

/**
 * The `window` view (device-frame Requirement 10.3): the Device around the whole window
 * (TV) or the phone-sized Handset over the feed column (phone, task 30), with the window
 * frame and the off-air block on, over the home-grid page (TV) or the feed page (phone),
 * and the Whole_Screen_Treatment fitted to the Device's Screen, as the Effects_Hook mounts
 * them on the real sites. The page is built first, so the Handset's first measurement
 * already finds the column. The Handset takes the X limits, since the fixture's column is
 * 600 px wide like X's. While Blocked the page, this fixture's controls included, takes no
 * input, and in phone mode the Backdrop always covers the controls panel: change the
 * signal through the URL.
 */
function mountWindow(stage: HTMLElement): void {
  const kind = current.mode;
  const phonePage = kind === 'phone' ? buildPhonePage(stage) : null;
  if (kind === 'tv') buildViewportPage(stage);
  device = mountDevice(win, {
    kind,
    windowFrame: true,
    offAirBlock: true,
    onUse,
    onError,
    handset:
      phonePage === null
        ? undefined
        : { limits: HANDSET_SCREEN_LIMITS.x, column: () => boxOf(phonePage.feed) },
  });
  const screen = (): Box | null => device?.screen() ?? null;
  const common = {
    frame,
    onUse,
    seed: current.seed,
    env: browserRenderEnv(win),
    zIndex: TREATMENT_Z_INDEX,
    onError,
  };
  if (phonePage === null) {
    handle = mountTvRenderer({
      ...common,
      mount: doc.documentElement,
      picture: null,
      screen,
      avoid: () => [],
    });
  } else {
    handle = mountPhoneRenderer({
      ...common,
      mount: doc.documentElement,
      feed: phonePage.feed,
      images: feedImages,
      screen,
      avoid: () => [],
      pixelFilter: current.pixelFilter,
    });
  }
}

// ---------------------------------------------------------------------------------------
// The controls panel
// ---------------------------------------------------------------------------------------

/** The value of the combined mode-and-view select. */
function screenChoice(p: FixtureParams): string {
  if (p.mode === 'phone') return p.view === 'window' ? 'phone:window' : 'phone';
  return `tv:${p.view}`;
}

function option(value: string, label: string, selected: boolean): HTMLOptionElement {
  const o = el('option', undefined, label);
  o.value = value;
  o.selected = selected;
  return o;
}

function fieldset(legend: string): HTMLFieldSetElement {
  const set = el('fieldset');
  set.append(el('legend', undefined, legend));
  return set;
}

function checkbox(
  id: string,
  label: string,
  checked: boolean,
): { readonly wrap: HTMLLabelElement; readonly input: HTMLInputElement } {
  const wrap = el('label', 'check');
  const input = el('input');
  input.type = 'checkbox';
  input.id = id;
  input.checked = checked;
  wrap.append(input, el('span', undefined, label));
  return { wrap, input };
}

function buildControls(panel: HTMLElement): void {
  panel.append(
    el('h1', undefined, 'Bad Reception fixture'),
    el(
      'p',
      undefined,
      'Browser check only, not part of the extension. The state below is held and ' +
        'written to the address bar; screenshot #tv-screen or #phone-screen.',
    ),
  );

  // Screen: mode and view. Changing it reloads with a fresh mount.
  const screenSet = fieldset('Screen');
  const screenLabel = el('label', undefined, 'Mode and view');
  screenLabel.htmlFor = 'ctl-screen';
  const screenSelect = el('select');
  screenSelect.id = 'ctl-screen';
  const choice = screenChoice(current);
  screenSelect.append(
    option('tv:player', 'TV: player, video source', choice === 'tv:player'),
    option('tv:canvas', 'TV: player, canvas source', choice === 'tv:canvas'),
    option('tv:fallback', 'TV: Frame_Fallback (frames blocked)', choice === 'tv:fallback'),
    option('tv:viewport', 'TV: Viewport_Screen', choice === 'tv:viewport'),
    option('tv:window', 'TV: cabinet around the window', choice === 'tv:window'),
    option('phone', 'Phone: social feed', choice === 'phone'),
    option('phone:window', 'Phone: handset over the feed column', choice === 'phone:window'),
  );
  screenSelect.addEventListener('change', () => {
    const value = screenSelect.value;
    if (value === 'phone' || value === 'phone:window') {
      reloadWith({ ...current, mode: 'phone', view: value === 'phone' ? 'player' : 'window' });
      return;
    }
    const view = value.slice(3);
    const next = TV_VIEWS.find((v) => v === view);
    reloadWith({ ...current, mode: 'tv', view: next ?? 'player' });
  });
  screenSet.append(screenLabel, screenSelect);

  // Signal: slider, exact number and the Stage_Midpoint buttons.
  const signalSet = fieldset('Signal');
  const sliderLabel = el('label', undefined, 'Signal (0 to 100)');
  sliderLabel.htmlFor = 'ctl-signal';
  const slider = el('input');
  slider.type = 'range';
  slider.id = 'ctl-signal';
  slider.min = '0';
  slider.max = '100';
  slider.step = '1';
  const exactLabel = el('label', undefined, 'Exact signal');
  exactLabel.htmlFor = 'ctl-signal-exact';
  const exact = el('input');
  exact.type = 'number';
  exact.id = 'ctl-signal-exact';
  exact.min = '0';
  exact.max = '100';
  exact.step = 'any';

  const stageButtons = el('div', 'stage-buttons');
  stageButtons.setAttribute('role', 'group');
  stageButtons.setAttribute('aria-label', 'Jump to a Stage_Midpoint');
  const buttons = STAGE_MIDPOINTS.map((signal, stage) => {
    const b = el('button', undefined, `Stage ${stage} · ${signal}`);
    b.type = 'button';
    b.setAttribute('aria-label', `Stage ${stage}, signal ${signal}`);
    b.addEventListener('click', () => setSignal(signal));
    stageButtons.append(b);
    return { b, signal };
  });

  const showSignal = (): void => {
    slider.value = String(Math.round(current.signal));
    exact.value = String(current.signal);
    slider.setAttribute('aria-valuetext', `Signal ${current.signal} of 100`);
    for (const { b, signal } of buttons) {
      b.setAttribute('aria-pressed', String(signal === current.signal));
    }
  };
  const setSignal = (value: number): void => {
    const signal = clampSignal(value, current.signal);
    signOffFirstFrame = false;
    current = { ...current, signal, signOff: false };
    showSignal();
    writeUrl();
    wake();
  };
  slider.addEventListener('input', () => setSignal(Number(slider.value)));
  exact.addEventListener('change', () => setSignal(Number(exact.value)));
  showSignal();
  signalSet.append(sliderLabel, slider, exactLabel, exact, stageButtons);

  // Calm and sound.
  const effectsSet = fieldset('Effects settings');
  const calm = checkbox('ctl-calm', 'Calm effects', current.calm);
  const mute = checkbox('ctl-mute', 'Mute effects sound', current.mute);
  calm.input.addEventListener('change', () => {
    current = { ...current, calm: calm.input.checked };
    writeUrl();
    wake();
  });
  mute.input.addEventListener('change', () => {
    current = { ...current, mute: mute.input.checked };
    writeUrl();
    wake();
  });
  effectsSet.append(calm.wrap, mute.wrap);

  // Mount options: the phone pixel filter and the seed. Changing either reloads.
  const mountSet = fieldset('Mount options');
  const filterLabel = el('label', undefined, 'Phone pixel filter');
  filterLabel.htmlFor = 'ctl-pixelfilter';
  const filterSelect = el('select');
  filterSelect.id = 'ctl-pixelfilter';
  const pf = current.pixelFilter;
  filterSelect.append(
    option('default', 'Production default', pf === undefined),
    option('on', 'Force SVG filters on', pf === true),
    option('off', 'Force Pixel_Fallback', pf === false),
  );
  filterSelect.disabled = current.mode !== 'phone';
  filterSelect.addEventListener('change', () => {
    const v = filterSelect.value;
    reloadWith({ ...current, pixelFilter: v === 'on' ? true : v === 'off' ? false : undefined });
  });
  const seedLabel = el('label', undefined, 'Seed');
  seedLabel.htmlFor = 'ctl-seed';
  const seed = el('input');
  seed.type = 'number';
  seed.id = 'ctl-seed';
  seed.step = '1';
  seed.value = String(current.seed);
  seed.addEventListener('change', () => {
    const n = Number(seed.value);
    if (Number.isFinite(n)) reloadWith({ ...current, seed: Math.trunc(n) || 0 });
  });
  mountSet.append(filterLabel, filterSelect, seedLabel, seed);

  // Readout: refreshed a few times a second, not announced (it would be constant chatter).
  const readout = el('p', 'readout');
  readout.setAttribute('aria-live', 'off');
  const refresh = (): void => {
    const calmOn = calmFlag(reducedMotion.matches, current.calm);
    const shown =
      latest === null
        ? 'no frame drawn yet'
        : `${latest.signal.toFixed(1)} (stage ${latest.stage})`;
    const lines = [
      `Signal ${current.signal} of 100`,
      `Displayed ${shown}`,
      `Calm ${calmOn ? 'on' : 'off'}${reducedMotion.matches ? ' (reduced motion)' : ''}`,
      `Effects sound ${current.mute ? 'muted' : 'on'}`,
    ];
    if (rendererFailed) lines.push('Renderer stopped after an error');
    const text = lines.join('\n');
    if (readout.textContent !== text) readout.textContent = text;
  };
  refresh();
  win.setInterval(refresh, READOUT_MS);

  panel.append(screenSet, signalSet, effectsSet, mountSet, readout);
  panel.append(
    el(
      'p',
      undefined,
      'Signal 0 opens on the test card; add signoff=1 to the URL to play the sign-off ' +
        'first. A browser set to reduced motion always gets calm effects.',
    ),
  );
}

// ---------------------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------------------

function start(): void {
  const stage = requireElement('stage');
  const panel = requireElement('controls');
  // Write the canonical URL at once, so defaults show in the address bar too.
  writeUrl();
  buildControls(panel);
  reducedMotion.addEventListener('change', wake);
  if (current.view === 'window') {
    mountWindow(stage);
  } else if (current.mode === 'phone') {
    mountPhone(stage);
  } else if (current.view === 'viewport') {
    mountViewport(stage);
  } else {
    void mountPlayer(stage, current.view);
  }
}

start();
