/**
 * The contract between the Effects_Hook (or the try-it page) and the two renderers.
 *
 * Types only: this module has no runtime code, touches no DOM, Chrome API, timer or clock,
 * and imports only types. The browser implementation of `RenderEnv` is `browserRenderEnv`
 * in `dom.ts`, because it needs the DOM.
 */

import type { Box } from './layout';
import type { SignalReading } from './reading';

/** What a renderer draws from at one animation frame. Supplied by the caller's `frame`. */
export interface FrameInput {
  /** The Displayed_Reading at this frame. */
  readonly reading: SignalReading;
  /** The Calm_Flag. */
  readonly calm: boolean;
  /** The `muteEffectsSound` setting. */
  readonly muteSound: boolean;
  /** Whether the Antenna_Control or the Raise_Phone_Control is shown. */
  readonly showControl: boolean;
  /** True when nothing is drawn: the renderer detaches its Shadow_Host and stops its loop. */
  readonly idle: boolean;
}

/**
 * The page facts and frame scheduling a renderer uses, so the frame loop runs against a
 * fake in Node tests. `requestFrame` and `cancelFrame` behave like `requestAnimationFrame`
 * and `cancelAnimationFrame`; `onVisibilityChange` returns a function that removes exactly
 * the listener it added and is idempotent; `viewport` is the layout viewport in viewport
 * coordinates, so `left` and `top` are 0.
 */
export interface RenderEnv {
  requestFrame(cb: (nowMs: number) => void): number;
  cancelFrame(id: number): void;
  isVisible(): boolean;
  onVisibilityChange(listener: () => void): () => void;
  viewport(): Box;
}

/** Options for the TV_Renderer. */
export interface TvRendererOptions {
  /** The Mount_Point: the player element, or `document.documentElement` for the Viewport_Screen. */
  readonly mount: HTMLElement;
  /** The Picture_Source; null selects the Viewport_Screen treatment. */
  readonly picture: HTMLVideoElement | HTMLCanvasElement | null;
  /** Place the Shadow_Host right after this child of `mount`; otherwise it is appended. */
  readonly insertAfter?: Element | null;
  /** The Viewport_Screen box, in viewport coordinates. */
  readonly screen?: () => Box | null;
  /** The Player_Controls boxes, which the Antenna_Control must not overlap. */
  readonly avoid: () => readonly Box[];
  /** Called once per animation frame for the frame's input. */
  readonly frame: (nowMs: number) => FrameInput;
  /** Called once per use of the Antenna_Control, with the event's time. */
  readonly onUse: (nowMs: number) => void;
  readonly seed: number;
  readonly env: RenderEnv;
  /**
   * The Shadow_Host's z-index. The YouTube stacking constant lives in the Selector_Module,
   * which renderers may not import, so the caller passes it in. Addition to the design.
   */
  readonly zIndex?: number;
  /**
   * Called once, after the renderer has destroyed itself, when any of its frame callbacks
   * or event handlers threw. Addition to the design, which names the callback but not
   * where it is passed.
   */
  readonly onError?: () => void;
}

/** Options for the Phone_Renderer. */
export interface PhoneRendererOptions {
  /** Where the fixed Shadow_Host is added (`document.documentElement`, or a page container). */
  readonly mount: HTMLElement;
  /** The Feed_Region: any scrolling element, or null when none was found. */
  readonly feed: HTMLElement | null;
  /**
   * The area the feed layers cover, in viewport coordinates. When given it replaces the
   * Feed_Region's box (the Feed_Region is still used for the image reveal), so the Effects_Hook
   * can fit the treatment to the whole Device Screen (device-frame Requirement 5.4). Left
   * out, the feed layers follow the Feed_Region as before.
   */
  readonly screen?: () => Box | null;
  /** The feed images to reveal. */
  readonly images: (feed: HTMLElement) => readonly HTMLImageElement[];
  /** The Navigation_Element boxes, which no layer may cover. */
  readonly avoid: () => readonly Box[];
  /** Called once per animation frame for the frame's input. */
  readonly frame: (nowMs: number) => FrameInput;
  /** Called once per use of the Raise_Phone_Control, with the event's time. */
  readonly onUse: (nowMs: number) => void;
  readonly seed: number;
  readonly env: RenderEnv;
  /** As for `TvRendererOptions.onError`. Addition to the design. */
  readonly onError?: () => void;
  /**
   * Forces the SVG pixel and LCD filters on or off. `true`: the filters are used when
   * `CSS.supports` accepts `backdrop-filter` with `blur(1px)` and with a filter reference,
   * and both filter ids (`br-pixelate`, `br-lcd`) resolve to SVG filter elements in the
   * shadow root; otherwise the Pixel_Fallback. `false`: always the Pixel_Fallback, and the
   * filters are not built. Left undefined, `PIXEL_FILTER_ENABLED` (true) decides, with the
   * same checks. Passed to `pixelFilterUsable(root, override)` once, at mount. The
   * content scripts leave it undefined; the browser-check fixture sets it for reproducible
   * screenshots. Addition to the design.
   */
  readonly pixelFilter?: boolean;
  /**
   * The Shadow_Host's z-index, as for `TvRendererOptions.zIndex`; none when undefined.
   * Addition to the design.
   */
  readonly zIndex?: number;
}

/**
 * A mounted renderer. `wake` restarts the animation loop after it stopped at idle (it does
 * nothing while the document is hidden or after `destroy`). `destroy` is idempotent: it
 * cancels the pending frame, removes every listener and observer, detaches the Shadow_Host
 * and closes any audio output.
 */
export interface RendererHandle {
  wake(): void;
  destroy(): void;
}
