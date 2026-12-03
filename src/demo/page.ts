/**
 * The page builder: fills the empty demonstration area of `index.html` with the Devices,
 * the Signal_Panel, the switches and the Stage_Announcer, writes the Rule_Texts and adds
 * the Source_Link, and returns the nodes the page controller and the renderers need.
 *
 * DOM module. Every node is built with `createElement` (through `createEl`), text is set
 * only through `textContent`, and listeners are attached only with `addEventListener`.
 * Nothing here calls `focus()`, reads `location`, `matchMedia` or `crypto`, or writes the
 * URL. The TV_Set and the Phone_Handset are plain elements drawn by `styles.css`; they
 * draw no antenna, reception bars or raise control of their own (Requirement 13.5), and
 * nothing is laid over either screen except what the renderers draw (Requirement 18.6).
 */

import { textBitmap } from '../content/shared/bitmap-font';
import { createEl, setText } from '../content/shared/dom';
import { DEFAULT_CONFIG } from '../engine';
import { REPO_URL } from './links';
import type { DisplayMode } from './options';
import type { PageView } from './page-model';
import { paintShapes } from './painter';
import { decayNote, ruleTexts } from './rules';
import type { Shape } from './shapes';

/** The headline drawn with the Bitmap_Font (Requirement 3.2). */
export const HEADLINE = 'Bad Reception';

/** The Screen_Label's accessible name (Requirement 16.3). */
export const TV_LABEL = 'Television showing a late-night broadcast';

/** The line shown under a Device whose renderer stopped (Requirement 20.1). */
export const FAILURE_LINE = 'The effect stopped in this browser. Reload to try again.';

/** The Source_Link's text (Requirement 5.3). */
export const SOURCE_LINK_TEXT = 'Source code on GitHub';

/** The widest the drawn headline may be, in CSS pixels, so the header stays compact. */
const HEADLINE_MAX_WIDTH = 400;

/** The headline's pixel drop shadow, in font pixels. */
const HEADLINE_SHADOW = 1;

/** The handset's key caps, left to right and top to bottom. */
const KEY_CAPS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'] as const;

/** The number of bars in the Signal_Panel's readout. */
const READOUT_BARS = 5;

/**
 * The whole-number scale of the Bitmap_Font headline.
 *
 * Invariants: pure and total; `clamp(floor(availableWidth / bitmapWidth), 2, 6)`; 2 for
 * any non-finite input, a bitmap width of 0 or less, or a quotient below 2; always a whole
 * number from 2 to 6.
 */
export function headlineScale(availableWidth: number, bitmapWidth: number): number {
  if (!Number.isFinite(availableWidth) || !Number.isFinite(bitmapWidth) || bitmapWidth <= 0) {
    return 2;
  }
  const scale = Math.floor(availableWidth / bitmapWidth);
  if (!Number.isFinite(scale) || scale < 2) return 2;
  return Math.min(6, scale);
}

/**
 * Lamp brightness on the TV cabinet for a Shown_Signal: dim at 0, full at 100.
 *
 * Invariants: pure and total; 0.25 + 0.75 × signal / 100 for a signal clamped to 0..100,
 * rounded to two places; 0.25 for a non-finite input. The lamp is a 9 px dot that only
 * follows the slider, so it never flashes.
 */
export function lampOpacity(shownSignal: number): number {
  const s = Number.isFinite(shownSignal) ? Math.min(100, Math.max(0, shownSignal)) : 0;
  return Math.round((0.25 + (0.75 * s) / 100) * 100) / 100;
}

/** The nodes the page controller and the renderers use. */
export interface PageNodes {
  /** The Devices row. */
  readonly devices: HTMLElement;
  /** The TV_Screen, the TV Mount_Point; null when the TV is not shown. */
  readonly tvScreen: HTMLElement | null;
  /** Where the Broadcast_Video or the Broadcast_Canvas goes; null without the TV. */
  readonly pictureSlot: HTMLElement | null;
  /** The Phone_Screen, the phone Mount_Point and the Sample_Feed's parent; null without the phone. */
  readonly phoneScreen: HTMLElement | null;
  /** The Signal_Panel. */
  readonly signalPanel: HTMLElement;
  /** Writes a PageView to the DOM; every write happens only when the value changed. */
  apply(view: PageView): void;
  /** Puts text in the Stage_Announcer. */
  announce(text: string): void;
  /** Shows the renderer-failure line under a Device. */
  showFailure(device: 'tv' | 'phone'): void;
  /** Whether the Signal_Panel is fixed at the bottom of the viewport now (narrow layout). */
  panelIsFixed(): boolean;
  /** Redraws the Bitmap_Font headline at the scale that fits its slot now. */
  drawHeadline(): void;
}

/** What the controls call. `main.ts` passes functions already wrapped in its error guard. */
export interface PageHandlers {
  readonly onSlider: (value: number) => void;
  readonly onDecay: () => void;
  readonly onCalm: (checked: boolean) => void;
  readonly onSound: (checked: boolean) => void;
}

/** Sets an attribute only when it differs. */
function setAttr(el: Element, name: string, value: string): void {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}

/** Sets `hidden` only when it differs. */
function setHidden(el: HTMLElement, hidden: boolean): void {
  if (el.hidden !== hidden) el.hidden = hidden;
}

/** Writes a note's text and hides it when there is none. */
function setNote(el: HTMLElement, text: string | null): void {
  setText(el, text ?? '');
  setHidden(el, text === null);
}

/** The TV_Set: cabinet, bezel, screen with its picture slot and Screen_Label, control panel. */
function buildTv(doc: Document): {
  readonly root: HTMLElement;
  readonly screen: HTMLElement;
  readonly slot: HTMLElement;
  readonly lamp: HTMLElement;
} {
  const slot = createEl(doc, 'div', { className: 'tv-picture', attrs: { 'aria-hidden': 'true' } });
  const label = createEl(doc, 'div', {
    className: 'tv-screen-label',
    attrs: { role: 'img', 'aria-label': TV_LABEL },
  });
  const screen = createEl(doc, 'div', { className: 'tv-screen' });
  screen.append(slot, label);

  const bezel = createEl(doc, 'div', { className: 'tv-bezel' });
  bezel.append(screen);

  const lamp = createEl(doc, 'span', { className: 'tv-lamp' });
  const knobs = createEl(doc, 'div', { className: 'tv-knobs' });
  knobs.append(
    createEl(doc, 'span', { className: 'tv-knob tv-knob-a' }),
    createEl(doc, 'span', { className: 'tv-knob tv-knob-b' }),
  );
  const panel = createEl(doc, 'div', { className: 'tv-panel', attrs: { 'aria-hidden': 'true' } });
  panel.append(
    createEl(doc, 'span', { className: 'tv-badge', text: 'BAD RECEPTION' }),
    lamp,
    knobs,
    createEl(doc, 'span', { className: 'tv-grille' }),
  );

  const face = createEl(doc, 'div', { className: 'tv-face' });
  face.append(bezel, panel);
  const root = createEl(doc, 'div', { className: 'tv' });
  root.append(face);
  return { root, screen, slot, lamp };
}

/** The Phone_Handset: body, earpiece, glass with the Phone_Screen, soft keys and keypad. */
function buildPhone(doc: Document): { readonly root: HTMLElement; readonly screen: HTMLElement } {
  const top = createEl(doc, 'div', { className: 'phone-top', attrs: { 'aria-hidden': 'true' } });
  top.append(createEl(doc, 'span', { className: 'phone-earpiece' }));

  const screen = createEl(doc, 'div', { className: 'phone-screen' });
  const glass = createEl(doc, 'div', { className: 'phone-glass' });
  glass.append(screen);

  const nav = createEl(doc, 'div', { className: 'phone-nav', attrs: { 'aria-hidden': 'true' } });
  nav.append(
    createEl(doc, 'span', { className: 'phone-softkey' }),
    createEl(doc, 'span', { className: 'phone-dpad' }),
    createEl(doc, 'span', { className: 'phone-softkey' }),
  );

  const keys = createEl(doc, 'div', { className: 'phone-keys', attrs: { 'aria-hidden': 'true' } });
  for (const cap of KEY_CAPS) keys.append(createEl(doc, 'span', { className: 'phone-key', text: cap }));

  const face = createEl(doc, 'div', { className: 'phone-face' });
  face.append(top, glass, nav, keys);
  const root = createEl(doc, 'div', { className: 'phone' });
  root.append(face);
  return { root, screen };
}

/** One switch row: the checkbox, its label, its description and its note. */
function buildSwitch(
  doc: Document,
  id: string,
  label: string,
  description: string,
  checked: boolean,
  onChange: (checked: boolean) => void,
): { readonly row: HTMLElement; readonly input: HTMLInputElement; readonly note: HTMLElement } {
  const input = createEl(doc, 'input', {
    className: 'switch',
    attrs: {
      type: 'checkbox',
      role: 'switch',
      id: `${id}-switch`,
      'aria-describedby': `${id}-desc ${id}-note`,
    },
  });
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));

  const text = createEl(doc, 'div', { className: 'setting-text' });
  const note = createEl(doc, 'p', { className: 'setting-note', attrs: { id: `${id}-note` } });
  note.hidden = true;
  text.append(
    createEl(doc, 'label', { className: 'setting-label', text: label, attrs: { for: `${id}-switch` } }),
    createEl(doc, 'p', { className: 'setting-desc', text: description, attrs: { id: `${id}-desc` } }),
    note,
  );

  const row = createEl(doc, 'div', { className: 'setting', attrs: { id: `${id}-row` } });
  row.append(input, text);
  return { row, input, note };
}

/**
 * Builds the demonstration area and fills the static sections' script-written text.
 *
 * Invariants:
 * - fills `#demo` (or, when it is missing, a new section appended to `main` or the body)
 *   with, in order: the Devices row for `mode` (TV then phone for `both`, else only that
 *   Device, with the `single` class), each Device followed by its hidden failure line; the
 *   Signal_Panel (the labelled range input 0..100 step 1, the `aria-hidden` readout with the
 *   Stage_Name, one `button type="button"` Decay_Button, the decay note and the
 *   Playback_Status); the Calm_Switch and the Sound_Switch (`role="switch"` checkboxes with
 *   visible labels and `aria-describedby` descriptions and notes); and the visually hidden
 *   polite, atomic Stage_Announcer;
 * - the TV_Set holds no antenna and the Phone_Screen holds nothing yet (the Sample_Feed is
 *   added by the caller), with no status bar or bars; knobs, grille, keypad, earpiece and
 *   picture slot are `aria-hidden`; the Screen_Label is `role="img"` with TV_LABEL;
 * - writes `ruleTexts(DEFAULT_CONFIG)` into `#rule-0`..`#rule-3` and
 *   `decayNote(DEFAULT_CONFIG)` into the decay note through `textContent`; appends the
 *   Source_Link to the install section exactly when REPO_URL is not empty;
 * - creates the headline canvas in `#headline-slot` and draws it at `headlineScale`;
 * - adds one listener per control, each calling only its handler; calls `focus()` on
 *   nothing; never throws for a document missing the static nodes (they are skipped).
 */
export function buildPage(
  doc: Document,
  mode: DisplayMode,
  calmChecked: boolean,
  handlers: PageHandlers,
): PageNodes {
  // ---- Static sections ----
  ruleTexts(DEFAULT_CONFIG).forEach((rule, index) => {
    const node = doc.getElementById(`rule-${String(index)}`);
    if (node !== null) setText(node, rule);
  });

  if (REPO_URL !== '') {
    const install = doc.getElementById('install-section');
    if (install !== null) {
      const link = createEl(doc, 'a', {
        className: 'source-link',
        text: SOURCE_LINK_TEXT,
        attrs: { href: REPO_URL, rel: 'noopener noreferrer' },
      });
      install.append(link);
    }
  }

  // ---- Headline ----
  const headlineSlot = doc.getElementById('headline-slot');
  const headlineCanvas = createEl(doc, 'canvas', { className: 'headline-canvas' });
  headlineSlot?.append(headlineCanvas);
  const bitmap = textBitmap(HEADLINE);
  const headlineShapes: readonly Shape[] = [
    { kind: 'text', x: HEADLINE_SHADOW, y: HEADLINE_SHADOW, scale: 1, text: HEADLINE, colour: 'accent-deep', alpha: 1 },
    { kind: 'text', x: 0, y: 0, scale: 1, text: HEADLINE, colour: 'accent', alpha: 1 },
  ];
  let headlineDrawnScale = 0;
  const drawHeadline = (): void => {
    if (headlineSlot === null) return;
    const width = Math.min(headlineSlot.clientWidth, HEADLINE_MAX_WIDTH);
    const scale = headlineScale(width, bitmap.width + HEADLINE_SHADOW);
    if (scale === headlineDrawnScale) return;
    headlineDrawnScale = scale;
    const cssWidth = (bitmap.width + HEADLINE_SHADOW) * scale;
    const cssHeight = (bitmap.height + HEADLINE_SHADOW) * scale;
    headlineCanvas.width = cssWidth;
    headlineCanvas.height = cssHeight;
    headlineCanvas.style.width = `${String(cssWidth)}px`;
    headlineCanvas.style.height = `${String(cssHeight)}px`;
    const ctx = headlineCanvas.getContext('2d');
    if (ctx === null) return;
    ctx.clearRect(0, 0, cssWidth, cssHeight);
    paintShapes(ctx, headlineShapes, scale, scale);
  };
  drawHeadline();

  // ---- Demonstration area ----
  let demo = doc.getElementById('demo');
  if (demo === null) {
    demo = createEl(doc, 'section', { className: 'demo', attrs: { id: 'demo', 'aria-label': 'Demonstration' } });
    (doc.querySelector('main') ?? doc.body).append(demo);
  }

  const devices = createEl(doc, 'div', { className: mode === 'both' ? 'devices' : 'devices single' });
  const failures: { tv: HTMLElement | null; phone: HTMLElement | null } = { tv: null, phone: null };

  let tvScreen: HTMLElement | null = null;
  let pictureSlot: HTMLElement | null = null;
  let lamp: HTMLElement | null = null;
  if (mode !== 'phone') {
    const tv = buildTv(doc);
    tvScreen = tv.screen;
    pictureSlot = tv.slot;
    lamp = tv.lamp;
    const failure = createEl(doc, 'p', { className: 'device-failure' });
    failure.hidden = true;
    failures.tv = failure;
    const wrap = createEl(doc, 'div', { className: 'device device-tv' });
    wrap.append(tv.root, failure);
    devices.append(wrap);
  }

  let phoneScreen: HTMLElement | null = null;
  if (mode !== 'tv') {
    const phone = buildPhone(doc);
    phoneScreen = phone.screen;
    const failure = createEl(doc, 'p', { className: 'device-failure' });
    failure.hidden = true;
    failures.phone = failure;
    const wrap = createEl(doc, 'div', { className: 'device device-phone' });
    wrap.append(phone.root, failure);
    devices.append(wrap);
  }

  // ---- Signal_Panel ----
  const slider = createEl(doc, 'input', {
    className: 'signal-slider',
    attrs: { type: 'range', id: 'signal-slider', min: '0', max: '100', step: '1' },
  });
  slider.addEventListener('input', () => handlers.onSlider(Number(slider.value)));
  const tuner = createEl(doc, 'div', { className: 'tuner' });
  tuner.append(
    createEl(doc, 'label', { className: 'tuner-label', text: 'Signal', attrs: { for: 'signal-slider' } }),
    slider,
  );

  const bars = createEl(doc, 'span', { className: 'readout-bars' });
  const barNodes: HTMLElement[] = [];
  for (let i = 0; i < READOUT_BARS; i += 1) {
    const bar = createEl(doc, 'span', { className: 'readout-bar' });
    barNodes.push(bar);
    bars.append(bar);
  }
  const number = createEl(doc, 'p', { className: 'readout-number' });
  const stageName = createEl(doc, 'p', { className: 'stage-name' });
  const readout = createEl(doc, 'div', { className: 'readout', attrs: { 'aria-hidden': 'true' } });
  readout.append(bars, number, stageName);

  const decayButton = createEl(doc, 'button', {
    className: 'decay-button',
    attrs: { type: 'button', 'aria-describedby': 'decay-note' },
  });
  decayButton.addEventListener('click', () => handlers.onDecay());
  const decay = createEl(doc, 'div', { className: 'decay' });
  decay.append(
    decayButton,
    createEl(doc, 'p', { className: 'decay-note', text: decayNote(DEFAULT_CONFIG), attrs: { id: 'decay-note' } }),
  );

  const status = createEl(doc, 'p', { className: 'playback-status' });

  const signalPanel = createEl(doc, 'div', {
    className: 'signal-panel',
    attrs: { role: 'group', 'aria-label': 'Signal controls' },
  });
  signalPanel.append(tuner, readout, decay, status);

  // ---- Switches ----
  const calm = buildSwitch(
    doc,
    'calm',
    'Calm effects',
    'Still effects with no motion or flicker.',
    calmChecked,
    (checked) => handlers.onCalm(checked),
  );
  const sound = buildSwitch(
    doc,
    'sound',
    'Sound',
    'A faint hiss from the TV when the picture is bad.',
    false,
    (checked) => handlers.onSound(checked),
  );
  const settings = createEl(doc, 'div', { className: 'settings' });
  settings.append(calm.row, sound.row);

  // ---- Stage_Announcer ----
  const announcer = createEl(doc, 'div', {
    className: 'visually-hidden',
    attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
  });

  demo.append(devices, signalPanel, settings, announcer);

  // ---- Writing a view ----
  let calmClass: boolean | null = null;
  let fill = '';
  let litBars = -1;
  let lampLevel = -1;

  return {
    devices,
    tvScreen,
    pictureSlot,
    phoneScreen,
    signalPanel,
    apply(view) {
      const value = String(view.sliderValue);
      if (slider.value !== value) slider.value = value;
      setAttr(slider, 'aria-valuetext', view.valueText);
      const nextFill = `${value}%`;
      if (nextFill !== fill) {
        fill = nextFill;
        slider.style.setProperty('--fill', nextFill);
      }
      setText(number, value);
      setText(stageName, view.stageName);
      const lit = READOUT_BARS - view.stage;
      if (lit !== litBars) {
        litBars = lit;
        barNodes.forEach((bar, index) => bar.classList.toggle('lit', index < lit));
      }
      if (lamp !== null) {
        const level = lampOpacity(view.shownSignal);
        if (level !== lampLevel) {
          lampLevel = level;
          lamp.style.opacity = String(level);
        }
      }

      setText(decayButton, view.decayLabel);
      setText(status, view.playbackStatus);

      setNote(calm.note, view.reducedMotionNote);
      setNote(sound.note, view.soundNote);
      if (sound.input.disabled !== view.soundDisabled) sound.input.disabled = view.soundDisabled;
      setHidden(sound.row, !view.showSound);

      if (calmClass !== view.calm) {
        calmClass = view.calm;
        doc.documentElement.classList.toggle('calm', view.calm);
      }
    },
    announce(text) {
      setText(announcer, text);
    },
    showFailure(device) {
      const line = failures[device];
      if (line === null) return;
      setText(line, FAILURE_LINE);
      setHidden(line, false);
    },
    panelIsFixed() {
      const view = doc.defaultView;
      if (view === null) return false;
      return view.getComputedStyle(signalPanel).position === 'fixed';
    },
    drawHeadline,
  };
}
