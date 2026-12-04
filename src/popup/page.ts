/**
 * The Popup_Page's DOM: built once, then written from the View_Model (Requirements 1.4,
 * 4.6, 5.7, 6.5, 8.7, 11, 12.3 to 12.5, 13, 15, 16.1, 16.7, 20.3).
 *
 * The page is drawn as a small piece of old hardware: a faceplate holding a recessed
 * glass screen (title, meter readout, activity line, demo label), then a focus panel with
 * one big tactile button, a tuning panel with the demo slider, a switch panel of physical
 * toggles, a status line and a footer with the try-it link. Every node is made once with
 * `createElement`, text is set only through `textContent`, and listeners are attached
 * only with `addEventListener`. Nothing uses `innerHTML` or an inline handler, and no
 * element gets a `tabindex`, so the Tab order is the source order (Requirement 15.3).
 * Importing this module touches no global; the document is reached only through the
 * root passed to `buildPage`.
 *
 * ## The tree and its class names (stable; popup.css relies on them)
 *
 * ```
 * main  .br-popup  (the root passed in; gets the --br-* palette variables and .calm)
 * ├─ div  .br-faceplate                       the hardware bezel around everything
 * │  ├─ div  .br-screen                       the recessed tube-glass screen
 * │  │  ├─ h1  #br-title  .br-title           level-1 heading, name "Bad Reception"
 * │  │  │  ├─ canvas  .br-title__art          aria-hidden bitmap "BAD RECEPTION"
 * │  │  │  └─ span  .visually-hidden          "Bad Reception"
 * │  │  ├─ div  #br-meter  .br-readout        the meter readout row
 * │  │  │  ├─ canvas  .br-meter               aria-hidden Bitmap_Meter (hidden until loaded)
 * │  │  │  └─ div  .br-readout__text
 * │  │  │     ├─ p  #br-signal-text  .br-signal-text   Signal_Text or "Tuning in…"
 * │  │  │     └─ p  #br-stage-name   .br-stage-name    Stage_Name
 * │  │  ├─ p  #br-activity  .br-activity      Activity_Text
 * │  │  └─ p  #br-demo-label  .br-demo-label  Demo_Label (amber), hidden when off
 * │  ├─ section  #br-focus  .br-panel .br-focus        the focus panel
 * │  │  ├─ h2  .br-panel__legend              engraved legend "Focus"
 * │  │  ├─ button  #br-focus-control  .br-focus-button  data-action="start"|"cancel"
 * │  │  ├─ p  #br-countdown  .br-countdown    "M:SS left", hidden unless running
 * │  │  ├─ p  #br-focus-hint  .br-focus-hint  focus hint (describes the button)
 * │  │  └─ p  #br-outcome  .br-outcome        Outcome_Text, hidden while running
 * │  ├─ div  #br-demo-slider-row  .br-panel .br-tuner  hidden unless demo mode is on
 * │  │  ├─ label  .br-tuner__label            "Set signal (demo)"
 * │  │  └─ input[type=range]  #br-demo-slider  .br-tuner__input
 * │  ├─ section  #br-switches  .br-panel .br-switches  the switch panel
 * │  │  ├─ h2  .br-panel__legend              engraved legend "Settings"
 * │  │  └─ div  .br-switch  (×4, also .br-switch--calm-effects, --mute-effects-sound,
 * │  │     │                 --demo-mode, --phone-window)
 * │  │     ├─ input[type=checkbox][role=switch]  #br-switch-<key>  .br-switch__input
 * │  │     ├─ label  .br-switch__label  (for the input)
 * │  │     │  ├─ span  .br-switch__track  aria-hidden; holds span .br-switch__thumb
 * │  │     │  └─ span  .br-switch__text   "Calm effects" / "Mute effects sound" / "Demo mode"
 * │  │     └─ p  #br-switch-<key>-desc  .br-switch__desc  linked by aria-describedby
 * │  │  └─ details  #br-rates  .br-rates     collapsed "Rates" section (Requirement 23)
 * │  │     ├─ summary  .br-rates__summary    "Rates"
 * │  │     └─ form  .br-rates__form  (novalidate)
 * │  │        ├─ p  #br-rates-note  .br-rates__note
 * │  │        ├─ div  .br-rate  (×4, also .br-rate--passive-drain, --intentional-drain,
 * │  │        │  │               --refill-away, --focus-bonus)
 * │  │        │  ├─ label  .br-rate__label
 * │  │        │  ├─ input[type=number]  #br-rate-<slug>  .br-rate__input  aria-invalid
 * │  │        │  └─ p  #br-rate-<slug>-msg  .br-rate__message  hidden when fine
 * │  │        └─ div  .br-rates__buttons: button[type=submit] .br-rates__save,
 * │  │                                    button .br-rates__reset
 * │  │  └─ details  #br-week  .br-rates       collapsed "This week" section
 * │  │     ├─ summary  #br-week-summary  .br-rates__summary
 * │  │     └─ div  #br-week-panel  .br-rates__form  role=group, labelled by the summary
 * │  │        └─ p  #br-week-<line>  .br-rates__note  (×5)
 * │  ├─ p  #br-status  .br-status  role=status aria-live=polite; .is-empty while empty
 * │  └─ footer  #br-try-it  .br-footer        only when the try-it address is set
 * │     └─ a  .br-try-it-link                 "Open the try-it page", new tab
 * └─ div  #br-live  .visually-hidden          the Live_Region (aria-live polite, atomic)
 * ```
 *
 * `<key>` is the kebab-case setting name: `calm-effects`, `mute-effects-sound`, `demo-mode`
 * or `phone-window`. Notes for the stylesheet:
 * - Hidden nodes carry the `hidden` attribute; popup.css should keep `[hidden]` as
 *   `display: none`.
 * - The switch input comes right before its label, so `.br-switch__input:checked +
 *   .br-switch__label .br-switch__track` and `.br-switch__input:focus-visible +
 *   .br-switch__label .br-switch__track` can draw the toggle and its focus ring when the
 *   input itself is visually reduced. The label holds the visible name, so clicking the
 *   track toggles the switch.
 * - `.br-focus-button[data-action="cancel"]` can be styled differently from start.
 * - The Status_Line is never `hidden` (a live region must stay in the accessibility tree
 *   to announce); while it holds no text it has the class `is-empty`, which the
 *   stylesheet should collapse to no padding, border or margin, not `display: none`.
 */

import type { FocusAction, ViewModel } from './view-model';
import { drawMeter, drawTitle } from './meter';
import { paletteCssVariables } from './palette';
import {
  RATE_FIELDS,
  UNREADABLE_TEXT,
  type RateFieldState,
  type RateKey,
  type RateTexts,
} from './rates';
import { signalText } from './text';
import { WEEK_SUMMARY, type WeekView } from './week-text';

// ---------------------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------------------

/** The four Settings_Switches, by their stored setting name. */
export type SettingKey = 'calmEffects' | 'muteEffectsSound' | 'demoMode' | 'phoneWindow';

/** How the Popup_Controller hears control activations. */
export interface PageHandlers {
  /** The Focus_Control was activated (click, Enter or Space). */
  readonly onFocusControl: () => void;
  /** A Settings_Switch was toggled to `value` by the user. */
  readonly onToggle: (key: SettingKey, value: boolean) => void;
  /** The Demo_Slider moved (`input` event), with its new whole value 0..100. */
  readonly onSliderInput: (value: number) => void;
  /** The Demo_Slider fired `change`, with its final whole value 0..100. */
  readonly onSliderChange: (value: number) => void;
  /** The Demo_Slider gained (true) or lost (false) keyboard focus. Optional. */
  readonly onSliderFocus?: (focused: boolean) => void;
  /**
   * A pointer was pressed on the Demo_Slider (true), or released or cancelled anywhere
   * after that (false). Optional.
   */
  readonly onSliderPointer?: (pressed: boolean) => void;
  /** The user typed in a Rates field; `texts` holds every field's current text. Optional. */
  readonly onRatesInput?: (texts: RateTexts) => void;
  /** The user asked to save the Rates (the Save button or Enter in a field). Optional. */
  readonly onRatesSave?: (texts: RateTexts) => void;
  /** The user pressed "Reset to defaults". Optional. */
  readonly onRatesReset?: () => void;
}

/** What the Rates section shows: built by the controller from `planRates`. */
export interface RatesView {
  /** True while the controls are locked (before the first read). */
  readonly disabled: boolean;
  /** One state per Rates field, in `RATE_FIELDS` order. */
  readonly fields: readonly RateFieldState[];
  /** When true, each input's text is set to its field's text (the user is not editing). */
  readonly fill: boolean;
}

/** Options for one `apply`. */
export interface ApplyOptions {
  /**
   * When true, the Demo_Slider's value and `aria-valuetext` are left as the user set
   * them (the slider guard of Requirement 12.7). Everything else is still written.
   */
  readonly keepSliderValue?: boolean;
}

/** The built Popup_Page with its nodes bound, and the hooks the controller drives. */
export interface BoundPage {
  /** Writes a View_Model to the DOM: texts, numbers, control states and the meter. */
  apply(model: ViewModel, options?: ApplyOptions): void;
  /** Puts text in the polite Live_Region. */
  announce(text: string): void;
  /** Shows the Status_Line text, or empties it when text is null. */
  status(text: string | null): void;
  /** Registers handlers for the controls; a later call replaces the earlier handlers. */
  on(handlers: PageHandlers): void;
  /** Turns calm mode on or off (the `calm` class on the root). */
  setCalm(calm: boolean): void;
  /** Writes the Rates section. Optional, so a test page may leave it out. */
  applyRates?(view: RatesView): void;
}

/** What one text node shows. */
export interface TextNodeUpdate {
  readonly text: string;
  readonly hidden: boolean;
}

/** What the page writes for one View_Model, node by node. */
export interface PageUpdate {
  /** The meter canvas: hidden until loaded; redrawn from these two numbers. */
  readonly meter: {
    readonly hidden: boolean;
    readonly barCount: number;
    readonly displayed: number;
  };
  readonly signalText: TextNodeUpdate;
  readonly stageName: TextNodeUpdate;
  readonly activity: TextNodeUpdate;
  readonly demoLabel: TextNodeUpdate;
  readonly focusControl: {
    readonly text: string;
    readonly disabled: boolean;
    readonly action: FocusAction;
  };
  readonly countdown: TextNodeUpdate;
  readonly focusHint: TextNodeUpdate;
  readonly outcome: TextNodeUpdate;
  /** The slider row and input; a null value or valuetext means "leave as it is". */
  readonly demoSlider: {
    readonly hidden: boolean;
    readonly disabled: boolean;
    readonly value: string | null;
    readonly ariaValueText: string | null;
  };
  readonly switches: {
    readonly [K in SettingKey]: { readonly checked: boolean; readonly disabled: boolean };
  };
}

// ---------------------------------------------------------------------------------------
// Ids, order and fixed texts
// ---------------------------------------------------------------------------------------

/** The id of each top-level part of the page. */
export const PAGE_IDS = Object.freeze({
  title: 'br-title',
  meter: 'br-meter',
  activity: 'br-activity',
  demoLabel: 'br-demo-label',
  focus: 'br-focus',
  demoSlider: 'br-demo-slider-row',
  switches: 'br-switches',
  status: 'br-status',
  tryIt: 'br-try-it',
} as const);

/** The id of one top-level part of the page. */
export type PageId = (typeof PAGE_IDS)[keyof typeof PAGE_IDS];

/**
 * The top-level parts of the page in display order, top to bottom (Requirement 1.4): the
 * bitmap title, the meter with the Signal_Text and Stage_Name, the Activity_Text, the
 * Demo_Label, the focus section, the Demo_Slider, the Settings_Switches, the Status_Line
 * and the Try_It_Link.
 *
 * Invariants: frozen; holds every `PAGE_IDS` value exactly once; `buildPage` appends the
 * parts in exactly this order (the first four inside the screen, which comes first in the
 * faceplate), leaving out only the Try_It_Link when there is no address. The visually
 * hidden Live_Region is not a shown part; it follows the faceplate.
 */
export const PAGE_ORDER: readonly PageId[] = Object.freeze([
  PAGE_IDS.title,
  PAGE_IDS.meter,
  PAGE_IDS.activity,
  PAGE_IDS.demoLabel,
  PAGE_IDS.focus,
  PAGE_IDS.demoSlider,
  PAGE_IDS.switches,
  PAGE_IDS.status,
  PAGE_IDS.tryIt,
]);

/** The parts drawn on the glass screen; the rest sit on the faceplate below it. */
const SCREEN_PARTS: ReadonlySet<PageId> = new Set<PageId>([
  PAGE_IDS.title,
  PAGE_IDS.meter,
  PAGE_IDS.activity,
  PAGE_IDS.demoLabel,
]);

/** The id of the Live_Region. */
export const LIVE_REGION_ID = 'br-live';

/** The class the stylesheet uses to hide text visually but keep it for screen readers. */
export const VISUALLY_HIDDEN_CLASS = 'visually-hidden';

/** The class on the root while the Calm_Flag is true. */
export const CALM_CLASS = 'calm';

/** The class on the Status_Line while it holds no text. */
export const STATUS_EMPTY_CLASS = 'is-empty';

/** The title's accessible name (Requirement 15.6). */
export const TITLE_NAME = 'Bad Reception';

/** The Demo_Slider's label (Requirement 12.5). */
export const SLIDER_LABEL = 'Set signal (demo)';

/** The Try_It_Link's text (Requirement 13.1). */
export const TRY_IT_TEXT = 'Open the try-it page';

/** The Rates section's summary, its one-line note and its two buttons (Requirement 23). */
export const RATES_SUMMARY = 'Rates';
export const RATES_NOTE = 'Signal points. Leave a field empty to use the default shown.';
export const SAVE_RATES_TEXT = 'Save rates';
export const RESET_RATES_TEXT = 'Reset to defaults';

/** Each Settings_Switch's label and one-line description (Requirement 11.1, 11.4; the
 * Phone window switch is device-frame Requirement 14.3). */
export const SWITCHES: readonly {
  readonly key: SettingKey;
  readonly slug: string;
  readonly label: string;
  readonly description: string;
}[] = Object.freeze([
  {
    key: 'calmEffects',
    slug: 'calm-effects',
    label: 'Calm effects',
    description: 'Still effects with no motion or flicker.',
  },
  {
    key: 'muteEffectsSound',
    slug: 'mute-effects-sound',
    label: 'Mute effects sound',
    description: 'No hiss from the TV.',
  },
  {
    key: 'demoMode',
    slug: 'demo-mode',
    label: 'Demo mode',
    description: 'Time runs faster, for demonstrations.',
  },
  {
    key: 'phoneWindow',
    slug: 'phone-window',
    label: 'Phone window',
    description: 'Open Instagram and X in a phone-sized window.',
  },
]);

const SLIDER_MIN = 0;
const SLIDER_MAX = 100;

// ---------------------------------------------------------------------------------------
// Pure parts
// ---------------------------------------------------------------------------------------

/** A text node that shows `text` and is hidden when it is null or empty. */
function optionalText(text: string | null): TextNodeUpdate {
  return text === null || text === '' ? { text: '', hidden: true } : { text, hidden: false };
}

/** A whole slider value 0..100 from any number; NaN counts as 0, infinities clamp. */
function sliderNumber(value: number): number {
  if (Number.isNaN(value)) return SLIDER_MIN;
  return Math.min(SLIDER_MAX, Math.max(SLIDER_MIN, Math.round(value)));
}

/**
 * The slider's `aria-valuetext` for a value: the Signal_Text of it (Requirement 12.5).
 *
 * Invariants: pure and never throws; equals `signalText` of the value rounded and clamped
 * to 0..100 (NaN as 0), so `sliderValueText(42)` is "Signal 42 of 100".
 */
export function sliderValueText(value: number): string {
  return signalText(sliderNumber(value));
}

/**
 * What the page writes for a View_Model (Requirement 4.6).
 *
 * Invariants:
 * - pure and never throws; reads only `model`; returns a new plain object each call;
 * - every text comes from the model: the Signal_Text always shown; the Stage_Name,
 *   Activity_Text and focus hint hidden when empty; the Demo_Label, Countdown and
 *   Outcome_Text hidden exactly when the model holds `null` (Requirement 1.4);
 * - the meter is hidden while not loaded, and carries the model's `barCount` and
 *   `displayedSignal`;
 * - the Focus_Control's text is the model's `focusLabel` and its action the model's
 *   `focusAction`;
 * - the Demo_Slider is hidden exactly when `demoSliderValue` is `null`; when shown its
 *   value is that number written in base 10 and its `aria-valuetext` is
 *   `sliderValueText` of it; when hidden both are `null` (left as they are);
 * - each switch is checked exactly when the model's setting is true;
 * - while `controlsDisabled` is true every control (the Focus_Control, the Demo_Slider and
 *   the four switches) is disabled (Requirement 15.7); a hidden Demo_Slider is also
 *   disabled, so it is never in the Tab order.
 */
export function pageUpdate(model: ViewModel): PageUpdate {
  const locked = model.controlsDisabled;
  const sliderValue = model.demoSliderValue;
  const sliderShown = sliderValue !== null;
  const switchState = (key: SettingKey): { checked: boolean; disabled: boolean } => ({
    checked: model.settings[key],
    disabled: locked,
  });
  return {
    meter: {
      hidden: !model.loaded,
      barCount: model.barCount,
      displayed: model.displayedSignal,
    },
    signalText: { text: model.signalText, hidden: false },
    stageName: optionalText(model.stageName),
    activity: optionalText(model.activityText),
    demoLabel: optionalText(model.demoLabel),
    focusControl: { text: model.focusLabel, disabled: locked, action: model.focusAction },
    countdown: optionalText(model.countdown),
    focusHint: optionalText(model.focusHint),
    outcome: optionalText(model.outcome),
    demoSlider: {
      hidden: !sliderShown,
      disabled: locked || !sliderShown,
      value: sliderShown ? String(sliderNumber(sliderValue)) : null,
      ariaValueText: sliderShown ? sliderValueText(sliderValue) : null,
    },
    switches: {
      calmEffects: switchState('calmEffects'),
      muteEffectsSound: switchState('muteEffectsSound'),
      demoMode: switchState('demoMode'),
      phoneWindow: switchState('phoneWindow'),
    },
  };
}

/**
 * The Try_It_Link's address, or null when the popup shows no link (Requirement 13.1 to
 * 13.3).
 *
 * Invariants: pure and never throws; null for the empty string, for anything that does
 * not parse as an absolute URL, and for any scheme other than `https:`; otherwise the
 * address exactly as given.
 */
export function tryItHref(url: string): string | null {
  if (url === '') return null;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------
// DOM helpers (only createElement, setAttribute, textContent)
// ---------------------------------------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  className: string,
  attrs: Readonly<Record<string, string>> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  node.className = className;
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function setText(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

function setHidden(node: HTMLElement, hidden: boolean): void {
  if (node.hidden !== hidden) node.hidden = hidden;
}

function setDisabled(node: HTMLButtonElement | HTMLInputElement, disabled: boolean): void {
  if (node.disabled !== disabled) node.disabled = disabled;
}

function setAttr(node: Element, name: string, value: string): void {
  if (node.getAttribute(name) !== value) node.setAttribute(name, value);
}

function writeText(node: HTMLElement, update: TextNodeUpdate): void {
  setText(node, update.text);
  setHidden(node, update.hidden);
}

/** Runs a handler so that a throw from it never escapes the event listener. */
function quietly(fn: () => void): void {
  try {
    fn();
  } catch {
    // Swallowed: the popup raises no uncaught error (Requirement 19.5).
  }
}

// ---------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------

/**
 * Builds the whole Popup_Page under `root` and returns it bound.
 *
 * Invariants:
 * - creates every node once, with `createElement` only, sets text only through
 *   `textContent` and attaches listeners only with `addEventListener` (Requirement
 *   20.3); no `tabindex` is set anywhere, so the Tab order is the source order;
 * - appends the parts in `PAGE_ORDER` (the class names in this module's header comment),
 *   then the Live_Region; creates the Try_It_Link (an `a` with `href` the address,
 *   `target="_blank"` and `rel="noopener noreferrer"`) only when `tryItHref(tryItUrl)` is
 *   not null;
 * - the title is an `h1` holding the `aria-hidden` title canvas, drawn once with
 *   `drawTitle`, and the visually hidden text "Bad Reception"; the meter canvas is
 *   `aria-hidden` (Requirement 5.7, 15.6);
 * - the controls are native: one `button` (Focus_Control), one `input type="range"`
 *   0..100 step 1 labelled "Set signal (demo)", four `input type="checkbox"
 *   role="switch"` each with a `label` and a description linked by `aria-describedby`;
 *   every control starts disabled until the first `apply` (Requirement 15.1, 15.2, 15.7);
 * - exactly two live regions: the Status_Line (`role="status"`, `aria-live="polite"`)
 *   and the visually hidden Live_Region (`aria-live="polite"`, `aria-atomic="true"`)
 *   (Requirement 16.1, 16.7);
 * - sets each `paletteCssVariables()` pair on the root's style and the class `br-popup`
 *   on it; adds nodes only inside `root` and changes nothing else in the document except
 *   for two passive pointer listeners on the document that end a slider press;
 * - `apply` writes exactly `pageUpdate(model)` (skipping the slider value and valuetext
 *   when `keepSliderValue` is set), touching only nodes whose value differs, and redraws
 *   the meter only when `barCount` or `displayedSignal` differs from the last drawing;
 * - handlers run only after `on` and never let a throw escape the event listener; the
 *   slider's `aria-valuetext` follows its value as the user moves it.
 */
export function buildPage(root: HTMLElement, tryItUrl: string): BoundPage {
  const doc = root.ownerDocument;
  let handlers: PageHandlers | null = null;
  const call = (fn: (h: PageHandlers) => void): void => {
    const current = handlers;
    if (current !== null) quietly(() => fn(current));
  };

  root.classList.add('br-popup');
  for (const [name, value] of paletteCssVariables()) root.style.setProperty(name, value);

  // The screen: title, meter readout, activity, demo label.
  const title = el(doc, 'h1', 'br-title', { id: PAGE_IDS.title });
  const titleArt = el(doc, 'canvas', 'br-title__art', { 'aria-hidden': 'true' });
  title.append(titleArt, el(doc, 'span', VISUALLY_HIDDEN_CLASS, {}, TITLE_NAME));

  const meterRow = el(doc, 'div', 'br-readout', { id: PAGE_IDS.meter });
  const meterCanvas = el(doc, 'canvas', 'br-meter', { 'aria-hidden': 'true' });
  meterCanvas.hidden = true;
  const readoutText = el(doc, 'div', 'br-readout__text');
  const signalLine = el(doc, 'p', 'br-signal-text', { id: 'br-signal-text' });
  const stageLine = el(doc, 'p', 'br-stage-name', { id: 'br-stage-name' });
  readoutText.append(signalLine, stageLine);
  meterRow.append(meterCanvas, readoutText);

  const activity = el(doc, 'p', 'br-activity', { id: PAGE_IDS.activity });
  const demoLabelLine = el(doc, 'p', 'br-demo-label', { id: PAGE_IDS.demoLabel });
  demoLabelLine.hidden = true;

  // The focus panel.
  const focus = el(doc, 'section', 'br-panel br-focus', {
    id: PAGE_IDS.focus,
    'aria-labelledby': 'br-focus-legend',
  });
  const focusLegend = el(doc, 'h2', 'br-panel__legend', { id: 'br-focus-legend' }, 'Focus');
  const focusButton = el(doc, 'button', 'br-focus-button', {
    id: 'br-focus-control',
    type: 'button',
    'data-action': 'start',
    'aria-describedby': 'br-focus-hint',
  });
  focusButton.disabled = true;
  const countdown = el(doc, 'p', 'br-countdown', { id: 'br-countdown' });
  countdown.hidden = true;
  const focusHint = el(doc, 'p', 'br-focus-hint', { id: 'br-focus-hint' });
  const outcome = el(doc, 'p', 'br-outcome', { id: 'br-outcome' });
  outcome.hidden = true;
  focus.append(focusLegend, focusButton, countdown, focusHint, outcome);

  // The tuning panel: the Demo_Slider.
  const sliderRow = el(doc, 'div', 'br-panel br-tuner', { id: PAGE_IDS.demoSlider });
  sliderRow.hidden = true;
  const slider = el(doc, 'input', 'br-tuner__input', {
    id: 'br-demo-slider',
    type: 'range',
    min: String(SLIDER_MIN),
    max: String(SLIDER_MAX),
    step: '1',
  });
  slider.value = String(SLIDER_MAX);
  slider.setAttribute('aria-valuetext', sliderValueText(SLIDER_MAX));
  slider.disabled = true;
  const sliderLabel = el(doc, 'label', 'br-tuner__label', { for: slider.id }, SLIDER_LABEL);
  sliderRow.append(sliderLabel, slider);

  // The switch panel.
  const switchPanel = el(doc, 'section', 'br-panel br-switches', {
    id: PAGE_IDS.switches,
    'aria-labelledby': 'br-switches-legend',
  });
  switchPanel.append(
    el(doc, 'h2', 'br-panel__legend', { id: 'br-switches-legend' }, 'Settings'),
  );
  const switchInputs = new Map<SettingKey, HTMLInputElement>();
  for (const spec of SWITCHES) {
    const inputId = `br-switch-${spec.slug}`;
    const descId = `${inputId}-desc`;
    const row = el(doc, 'div', `br-switch br-switch--${spec.slug}`);
    const input = el(doc, 'input', 'br-switch__input', {
      id: inputId,
      type: 'checkbox',
      role: 'switch',
      'aria-describedby': descId,
    });
    input.disabled = true;
    const label = el(doc, 'label', 'br-switch__label', { for: inputId });
    const track = el(doc, 'span', 'br-switch__track', { 'aria-hidden': 'true' });
    track.append(el(doc, 'span', 'br-switch__thumb'));
    label.append(track, el(doc, 'span', 'br-switch__text', {}, spec.label));
    const desc = el(doc, 'p', 'br-switch__desc', { id: descId }, spec.description);
    row.append(input, label, desc);
    switchPanel.append(row);
    switchInputs.set(spec.key, input);
    const key = spec.key;
    input.addEventListener('change', () => call((h) => h.onToggle(key, input.checked)));
  }

  // The Rates section: a native, collapsed details element in the switch panel.
  const rates = el(doc, 'details', 'br-rates', { id: 'br-rates' });
  rates.append(el(doc, 'summary', 'br-rates__summary', {}, RATES_SUMMARY));
  const ratesForm = el(doc, 'form', 'br-rates__form', {
    novalidate: '',
    'aria-describedby': 'br-rates-note',
  });
  ratesForm.append(el(doc, 'p', 'br-rates__note', { id: 'br-rates-note' }, RATES_NOTE));
  const rateInputs = new Map<RateKey, HTMLInputElement>();
  const rateMessages = new Map<RateKey, HTMLElement>();
  for (const spec of RATE_FIELDS) {
    const inputId = `br-rate-${spec.slug}`;
    const messageId = `${inputId}-msg`;
    const row = el(doc, 'div', `br-rate br-rate--${spec.slug}`);
    const label = el(doc, 'label', 'br-rate__label', { for: inputId }, spec.label);
    const attrs: Readonly<Record<string, string>> = {
      id: inputId,
      type: 'number',
      inputmode: 'decimal',
      step: 'any',
      min: String(spec.min),
      ...(spec.max === null ? {} : { max: String(spec.max) }),
      placeholder: spec.placeholder,
      'aria-describedby': messageId,
      'aria-invalid': 'false',
    };
    const input = el(doc, 'input', 'br-rate__input', attrs);
    input.disabled = true;
    const message = el(doc, 'p', 'br-rate__message', { id: messageId });
    message.hidden = true;
    row.append(label, input, message);
    ratesForm.append(row);
    rateInputs.set(spec.key, input);
    rateMessages.set(spec.key, message);
  }
  const ratesButtons = el(doc, 'div', 'br-rates__buttons');
  const saveRates = el(doc, 'button', 'br-rates__save', { type: 'submit' }, SAVE_RATES_TEXT);
  const resetRatesButton = el(
    doc,
    'button',
    'br-rates__reset',
    { type: 'button' },
    RESET_RATES_TEXT,
  );
  saveRates.disabled = true;
  resetRatesButton.disabled = true;
  ratesButtons.append(saveRates, resetRatesButton);
  ratesForm.append(ratesButtons);
  rates.append(ratesForm);
  switchPanel.append(rates);

  // The weekly report: a native, collapsed details element in the switch panel, styled with
  // the Rates section's classes. Its five lines are written by `apply` from `model.week`.
  const weekLineKeys: readonly (keyof WeekView)[] = ['feeds', 'videos', 'offAir', 'focus', 'busiest'];
  const weekDetails = el(doc, 'details', 'br-rates', { id: 'br-week' });
  // Own ids for the summary and the panel (ids must be unique in the document); the shared
  // class names stay for styling. The panel is named by its summary.
  weekDetails.append(
    el(doc, 'summary', 'br-rates__summary', { id: 'br-week-summary' }, WEEK_SUMMARY),
  );
  const weekBody = el(doc, 'div', 'br-rates__form', {
    id: 'br-week-panel',
    role: 'group',
    'aria-labelledby': 'br-week-summary',
  });
  const weekLines = new Map<keyof WeekView, HTMLElement>();
  for (const key of weekLineKeys) {
    const line = el(doc, 'p', 'br-rates__note', { id: `br-week-${key}` });
    weekLines.set(key, line);
    weekBody.append(line);
  }
  weekDetails.append(weekBody);
  switchPanel.append(weekDetails);
  const rateText = (key: RateKey): string => {
    const input = rateInputs.get(key);
    if (input === undefined) return '';
    return input.validity.badInput ? UNREADABLE_TEXT : input.value;
  };
  const typedRates = (): RateTexts => ({
    passiveDrainPerMinute: rateText('passiveDrainPerMinute'),
    intentionalDrainPerMinute: rateText('intentionalDrainPerMinute'),
    awayRefillPerMinute: rateText('awayRefillPerMinute'),
    focusBonus: rateText('focusBonus'),
  });
  for (const input of rateInputs.values()) {
    input.addEventListener('input', () => call((h) => h.onRatesInput?.(typedRates())));
  }
  ratesForm.addEventListener('submit', (event) => {
    event.preventDefault();
    call((h) => h.onRatesSave?.(typedRates()));
  });
  resetRatesButton.addEventListener('click', () => call((h) => h.onRatesReset?.()));

  // The Status_Line and the Try_It_Link.
  const statusLine = el(doc, 'p', `br-status ${STATUS_EMPTY_CLASS}`, {
    id: PAGE_IDS.status,
    role: 'status',
    'aria-live': 'polite',
  });

  const href = tryItHref(tryItUrl);
  let footer: HTMLElement | null = null;
  if (href !== null) {
    footer = el(doc, 'footer', 'br-footer', { id: PAGE_IDS.tryIt });
    footer.append(
      el(
        doc,
        'a',
        'br-try-it-link',
        { href, target: '_blank', rel: 'noopener noreferrer' },
        TRY_IT_TEXT,
      ),
    );
  }

  // Assemble in PAGE_ORDER: the screen first in the faceplate, then the rest.
  const parts: Readonly<Record<PageId, HTMLElement | null>> = {
    [PAGE_IDS.title]: title,
    [PAGE_IDS.meter]: meterRow,
    [PAGE_IDS.activity]: activity,
    [PAGE_IDS.demoLabel]: demoLabelLine,
    [PAGE_IDS.focus]: focus,
    [PAGE_IDS.demoSlider]: sliderRow,
    [PAGE_IDS.switches]: switchPanel,
    [PAGE_IDS.status]: statusLine,
    [PAGE_IDS.tryIt]: footer,
  };
  const faceplate = el(doc, 'div', 'br-faceplate');
  const screen = el(doc, 'div', 'br-screen');
  faceplate.append(screen);
  for (const id of PAGE_ORDER) {
    const part = parts[id];
    if (part === null) continue;
    (SCREEN_PARTS.has(id) ? screen : faceplate).append(part);
  }

  const live = el(doc, 'div', VISUALLY_HIDDEN_CLASS, {
    id: LIVE_REGION_ID,
    'aria-live': 'polite',
    'aria-atomic': 'true',
  });
  root.append(faceplate, live);

  drawTitle(titleArt);

  // Control listeners: each calls the current handlers, if any.
  const sliderValue = (): number => sliderNumber(Number(slider.value));
  let pressed = false;
  focusButton.addEventListener('click', () => call((h) => h.onFocusControl()));
  slider.addEventListener('input', () => {
    const value = sliderValue();
    setAttr(slider, 'aria-valuetext', sliderValueText(value));
    call((h) => h.onSliderInput(value));
  });
  slider.addEventListener('change', () => {
    const value = sliderValue();
    setAttr(slider, 'aria-valuetext', sliderValueText(value));
    call((h) => h.onSliderChange(value));
  });
  slider.addEventListener('focus', () => call((h) => h.onSliderFocus?.(true)));
  slider.addEventListener('blur', () => call((h) => h.onSliderFocus?.(false)));
  slider.addEventListener(
    'pointerdown',
    () => {
      pressed = true;
      call((h) => h.onSliderPointer?.(true));
    },
    { passive: true },
  );
  const release = (): void => {
    if (!pressed) return;
    pressed = false;
    call((h) => h.onSliderPointer?.(false));
  };
  doc.addEventListener('pointerup', release, { passive: true });
  doc.addEventListener('pointercancel', release, { passive: true });

  let drawn: { barCount: number; displayed: number } | null = null;

  return {
    apply(model, options) {
      const update = pageUpdate(model);

      setHidden(meterCanvas, update.meter.hidden);
      if (
        drawn === null ||
        drawn.barCount !== update.meter.barCount ||
        drawn.displayed !== update.meter.displayed
      ) {
        drawn = { barCount: update.meter.barCount, displayed: update.meter.displayed };
        drawMeter(meterCanvas, drawn.barCount, drawn.displayed);
      }
      writeText(signalLine, update.signalText);
      writeText(stageLine, update.stageName);
      writeText(activity, update.activity);
      writeText(demoLabelLine, update.demoLabel);

      setText(focusButton, update.focusControl.text);
      setDisabled(focusButton, update.focusControl.disabled);
      setAttr(focusButton, 'data-action', update.focusControl.action);
      writeText(countdown, update.countdown);
      writeText(focusHint, update.focusHint);
      writeText(outcome, update.outcome);

      setHidden(sliderRow, update.demoSlider.hidden);
      setDisabled(slider, update.demoSlider.disabled);
      if (options?.keepSliderValue !== true) {
        const { value, ariaValueText } = update.demoSlider;
        if (value !== null && slider.value !== value) slider.value = value;
        if (ariaValueText !== null) setAttr(slider, 'aria-valuetext', ariaValueText);
      }

      for (const spec of SWITCHES) {
        const input = switchInputs.get(spec.key);
        if (input === undefined) continue;
        const state = update.switches[spec.key];
        if (input.checked !== state.checked) input.checked = state.checked;
        setDisabled(input, state.disabled);
      }

      const weekModel = model.week;
      if (weekModel !== undefined) {
        for (const key of weekLineKeys) {
          const line = weekLines.get(key);
          if (line !== undefined) setText(line, weekModel[key]);
        }
      }
    },
    announce(text) {
      setText(live, text);
    },
    status(text) {
      const shown = text ?? '';
      setText(statusLine, shown);
      statusLine.classList.toggle(STATUS_EMPTY_CLASS, shown === '');
    },
    on(next) {
      handlers = next;
    },
    setCalm(calm) {
      root.classList.toggle(CALM_CLASS, calm);
    },
    applyRates(view) {
      for (const field of view.fields) {
        const input = rateInputs.get(field.key);
        const message = rateMessages.get(field.key);
        if (input === undefined || message === undefined) continue;
        if (view.fill && input.value !== field.text) input.value = field.text;
        setDisabled(input, view.disabled);
        setAttr(input, 'aria-invalid', field.invalid ? 'true' : 'false');
        writeText(message, optionalText(field.message));
      }
      setDisabled(saveRates, view.disabled);
      setDisabled(resetRatesButton, view.disabled);
    },
  };
}
