/**
 * Shared DOM plumbing for the renderers: element helpers, the Shadow_Host, the frame loop,
 * the error guard and the browser `RenderEnv`.
 *
 * Importing this module touches no global: every DOM, `window` and `document` access
 * happens inside a function call, so the frame loop, the error guard and the disposer run
 * in plain Node tests against a fake `RenderEnv`. Nodes are made only with `createElement`
 * and `createElementNS`, and text is set only through `textContent`, so YouTube's Trusted
 * Types never fire. Nothing here logs, focuses an element, or touches a Host_DOM node other
 * than adding and removing our own Shadow_Host.
 */

import type { Box } from './layout';
import type { RenderEnv } from './renderer-types';

/** The SVG namespace, for `createElementNS`. */
export const SVG_NS = 'http://www.w3.org/2000/svg';

/** The class of the `aria-hidden` wrapper that holds every non-control element. */
export const LAYERS_CLASS = 'br-layers';

/**
 * Rules every Shadow_Host's sheet starts with. The wrapper and everything in it take no
 * pointer events; `hidden` always hides. Controls are siblings of the wrapper and must set
 * `pointer-events: auto` in their own rules, because the host's `none` is inherited.
 */
export const BASE_CSS = [
  `.${LAYERS_CLASS} { position: absolute; inset: 0; pointer-events: none; }`,
  `.${LAYERS_CLASS} * { pointer-events: none; }`,
  '[hidden] { display: none !important; }',
].join('\n');

/** Wraps a removal so that the second and later calls do nothing. */
function once(remove: () => void): () => void {
  let done = false;
  return () => {
    if (done) return;
    done = true;
    remove();
  };
}

/** Optional class, text and attributes for a new element. */
export interface ElementSpec {
  readonly className?: string;
  readonly text?: string;
  readonly attrs?: Readonly<Record<string, string>>;
}

/**
 * Makes an HTML element in `doc`.
 *
 * Invariants: uses only `createElement`, `setAttribute` and `textContent`; the element is
 * detached (the caller appends it inside a shadow root); never throws for a valid tag name
 * and attribute names; adds no listener.
 */
export function createEl<K extends keyof HTMLElementTagNameMap>(
  doc: Document,
  tag: K,
  spec: ElementSpec = {},
): HTMLElementTagNameMap[K] {
  const el = doc.createElement(tag);
  if (spec.className !== undefined) el.className = spec.className;
  if (spec.text !== undefined) el.textContent = spec.text;
  const attrs = spec.attrs;
  if (attrs !== undefined) {
    for (const name of Object.keys(attrs)) {
      const value = attrs[name];
      if (value !== undefined) el.setAttribute(name, value);
    }
  }
  return el;
}

/**
 * Makes an SVG element in `doc` with the given attributes.
 *
 * Invariants: uses only `createElementNS` with SVG_NS and `setAttribute`; the element is
 * detached; never throws for a valid tag name and attribute names; adds no listener.
 */
export function createSvgEl<K extends keyof SVGElementTagNameMap>(
  doc: Document,
  tag: K,
  attrs: Readonly<Record<string, string>> = {},
): SVGElementTagNameMap[K] {
  const el = doc.createElementNS(SVG_NS, tag);
  for (const name of Object.keys(attrs)) {
    const value = attrs[name];
    if (value !== undefined) el.setAttribute(name, value);
  }
  return el;
}

/**
 * Sets a node's text through `textContent`, only when it differs.
 *
 * Invariants: never parses markup; leaves the node untouched when the text is unchanged,
 * so calling it every frame causes no DOM mutation.
 */
export function setText(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/**
 * Sets one inline style property on one of our own elements, only when it differs.
 *
 * Invariants: must be given only elements inside a Shadow_Host's shadow root, or the
 * Shadow_Host itself; leaves the element untouched when the value is unchanged, so calling
 * it every frame causes no style invalidation; an empty `value` removes the property.
 */
export function setStyle(el: HTMLElement | SVGElement, property: string, value: string): void {
  if (el.style.getPropertyValue(property) === value) return;
  if (value === '') el.style.removeProperty(property);
  else el.style.setProperty(property, value);
}

/** The Shadow_Host's element name: an undefined custom element, so no host rule for `div` matches it. */
export type ShadowHostTag = `bad-reception-${string}`;

/** How to build a Shadow_Host. */
export interface ShadowHostSpec {
  readonly tagName: ShadowHostTag;
  /** `absolute` inside the player, `fixed` over the viewport. */
  readonly position: 'absolute' | 'fixed';
  /** The renderer's rules; BASE_CSS is prepended. */
  readonly css: string;
  readonly zIndex?: number;
  /** Where the host is attached. */
  readonly mount: Element;
  /** Attach right after this child of `mount`; otherwise append to `mount`. */
  readonly insertAfter?: Element | null;
}

/** A built Shadow_Host. */
export interface ShadowHost {
  /** The one element added to the Host_DOM. */
  readonly host: HTMLElement;
  /** Its open shadow root, which holds every other injected node. */
  readonly root: ShadowRoot;
  /** The `aria-hidden="true"` wrapper for every non-control element. */
  readonly layers: HTMLDivElement;
  /** Adds the host to the mount if it is not there yet. */
  attach(): void;
  /** Removes the host from wherever it is. */
  detach(): void;
  /** Attaches when `wanted`, detaches otherwise. */
  setAttached(wanted: boolean): void;
  isAttached(): boolean;
  /** Fits the host to `box` (viewport coordinates for a fixed host); null fills the containing block. */
  place(box: Box | null): void;
}

/** The host's fixed inline style. `all: initial` comes first so the later longhands win. */
function hostStyle(position: 'absolute' | 'fixed', zIndex: number | undefined): string {
  const parts = [
    'all: initial',
    'display: block',
    `position: ${position}`,
    'inset: 0',
    'pointer-events: none',
    'contain: layout style',
  ];
  if (zIndex !== undefined && Number.isFinite(zIndex)) {
    parts.push(`z-index: ${Math.round(zIndex)}`);
  }
  return parts.join('; ') + ';';
}

function px(value: number): string {
  return `${Number.isFinite(value) ? value : 0}px`;
}

/**
 * Builds a Shadow_Host, detached.
 *
 * Invariants:
 * - the host is a `spec.tagName` element (an undefined custom element) whose inline style
 *   sets `all: initial`, `display: block`, the given `position`, `inset: 0`,
 *   `pointer-events: none`, `contain: layout style` and, if given and finite, `z-index`;
 *   it never carries `opacity`, `filter`, `mask` or `mix-blend-mode`, so backdrop layers
 *   inside it can see the page;
 * - it has an open shadow root whose only styles are one constructed `CSSStyleSheet`
 *   filled with `replaceSync(BASE_CSS + spec.css)` and adopted by the root, so no rule
 *   reaches a Host_DOM node and no host rule reaches an injected node except the host;
 * - the root holds the `aria-hidden="true"` wrapper `layers`; controls are appended to
 *   `root` beside it;
 * - building attaches nothing; `attach` only inserts our host (after `insertAfter` while
 *   that is still a child of `mount`, else at the end of `mount`) and does nothing when the
 *   host is already a child of `mount`; `detach` only removes our host; both are
 *   idempotent and never move, change or remove a Host_DOM node;
 * - `place` writes the host's own inline position only when it changes.
 */
export function createShadowHost(doc: Document, spec: ShadowHostSpec): ShadowHost {
  const host = doc.createElement(spec.tagName);
  host.style.cssText = hostStyle(spec.position, spec.zIndex);
  const root = host.attachShadow({ mode: 'open' });
  const Sheet = doc.defaultView?.CSSStyleSheet ?? CSSStyleSheet;
  const sheet = new Sheet();
  sheet.replaceSync(`${BASE_CSS}\n${spec.css}`);
  root.adoptedStyleSheets = [sheet];

  const layers = createEl(doc, 'div', {
    className: LAYERS_CLASS,
    attrs: { 'aria-hidden': 'true' },
  });
  root.appendChild(layers);

  let placed = '';

  const attach = (): void => {
    const mount = spec.mount;
    if (host.parentNode === mount) return;
    const after = spec.insertAfter ?? null;
    const ref = after !== null && after.parentNode === mount ? after.nextSibling : null;
    mount.insertBefore(host, ref);
  };

  const detach = (): void => {
    if (host.parentNode !== null) host.remove();
  };

  return {
    host,
    root,
    layers,
    attach,
    detach,
    setAttached(wanted) {
      if (wanted) attach();
      else detach();
    },
    isAttached: () => host.parentNode === spec.mount,
    place(box) {
      const key = box === null ? 'fill' : `${box.left},${box.top},${box.width},${box.height}`;
      if (key === placed) return;
      placed = key;
      if (box === null) {
        setStyle(host, 'inset', '0');
        setStyle(host, 'width', '');
        setStyle(host, 'height', '');
        return;
      }
      setStyle(host, 'inset', 'auto');
      setStyle(host, 'left', px(box.left));
      setStyle(host, 'top', px(box.top));
      setStyle(host, 'width', px(Math.max(0, box.width)));
      setStyle(host, 'height', px(Math.max(0, box.height)));
    },
  };
}

/** Runs frame callbacks and event handlers so that a throw tears the renderer down quietly. */
export interface ErrorGuard {
  /** A function that runs `fn` under the guard; after a failure it does nothing. */
  wrap<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void;
  /** Runs `fn` under the guard now. */
  run(fn: () => void): void;
  /** True once any guarded call has thrown. */
  failed(): boolean;
}

/**
 * Builds an error guard.
 *
 * Invariants: a guarded call that throws is caught, never rethrown and never logged; on
 * the first throw the guard is marked failed, then `destroy` is called once and then
 * `onError` once, each in its own try/catch so neither can raise an uncaught error; after
 * that every guarded call does nothing, so a destroyed renderer cannot draw again; a
 * throw from `destroy` or `onError` is swallowed too.
 */
export function createErrorGuard(destroy: () => void, onError?: () => void): ErrorGuard {
  let failed = false;

  const fail = (): void => {
    if (failed) return;
    failed = true;
    try {
      destroy();
    } catch {
      // Swallowed: the Effects never raise an uncaught error or log.
    }
    try {
      onError?.();
    } catch {
      // Swallowed for the same reason.
    }
  };

  const run = (fn: () => void): void => {
    if (failed) return;
    try {
      fn();
    } catch {
      fail();
    }
  };

  function wrap<A extends unknown[]>(fn: (...args: A) => void): (...args: A) => void {
    return (...args: A): void => run(() => fn(...args));
  }

  return { wrap, run, failed: () => failed };
}

/** Collects clean-up functions and runs them once. */
export interface Disposer {
  /** Adds a clean-up; after `dispose` it runs at once instead. */
  add(cleanup: () => void): void;
  /** Runs every clean-up, newest first. Idempotent. */
  dispose(): void;
}

/**
 * Builds a disposer.
 *
 * Invariants: each added clean-up runs exactly once, in reverse order of adding; a
 * clean-up that throws is swallowed and the rest still run; `dispose` is idempotent; a
 * clean-up added after `dispose` runs immediately.
 */
export function createDisposer(): Disposer {
  let disposed = false;
  const cleanups: (() => void)[] = [];
  const runQuietly = (cleanup: () => void): void => {
    try {
      cleanup();
    } catch {
      // Swallowed: tearing down must finish and must not log.
    }
  };
  return {
    add(cleanup) {
      if (disposed) runQuietly(cleanup);
      else cleanups.push(cleanup);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      while (cleanups.length > 0) {
        const cleanup = cleanups.pop();
        if (cleanup !== undefined) runQuietly(cleanup);
      }
    },
  };
}

/**
 * Adds a guarded event listener and returns its removal.
 *
 * Invariants: the handler runs inside `guard`; the listener is passive unless `options`
 * says otherwise, so host page events are never cancelled through it; the returned
 * function removes exactly this listener (with the same `capture`) and is idempotent.
 * Stopping propagation is allowed only in handlers on our own controls.
 */
export function listen<E extends Event>(
  target: EventTarget,
  type: string,
  handler: (event: E) => void,
  guard: ErrorGuard,
  options: AddEventListenerOptions = { passive: true },
): () => void {
  const wrapped = guard.wrap((event: Event) => handler(event as E));
  target.addEventListener(type, wrapped, options);
  const capture = options.capture === true;
  return once(() => target.removeEventListener(type, wrapped, { capture }));
}

/** A running frame loop. */
export interface FrameLoop {
  /** Requests a frame if none is pending, the loop is not stopped and the document is visible. */
  wake(): void;
  /** Cancels the pending frame and removes the visibility listener for good. Idempotent. */
  stop(): void;
}

/**
 * Starts a frame loop and requests its first frame.
 *
 * Invariants:
 * - at most one frame request is pending at any time, so `step` runs at most once per
 *   animation frame;
 * - `step` runs inside `guard` with the frame's timestamp; it returns true to keep the
 *   loop running and false at idle, after which no frame is requested until `wake`;
 * - while `env.isVisible()` is false no frame is requested and `step` does not run; when
 *   the document becomes hidden the pending frame is cancelled; when it becomes visible
 *   a frame is requested at once, so drawing resumes within one animation frame;
 * - after `stop`, or once the guard has failed, no frame is requested and `step` never
 *   runs again.
 */
export function startFrameLoop(
  env: RenderEnv,
  step: (nowMs: number) => boolean,
  guard: ErrorGuard,
): FrameLoop {
  let pending: number | null = null;
  let stopped = false;

  const onFrame = guard.wrap((nowMs: number) => {
    pending = null;
    if (stopped || !env.isVisible()) return;
    if (step(nowMs)) request();
  });

  function request(): void {
    if (pending !== null || stopped || guard.failed() || !env.isVisible()) return;
    pending = env.requestFrame(onFrame);
  }

  const cancel = (): void => {
    if (pending === null) return;
    const id = pending;
    pending = null;
    env.cancelFrame(id);
  };

  const removeVisibility = env.onVisibilityChange(
    guard.wrap(() => {
      if (env.isVisible()) request();
      else cancel();
    }),
  );

  guard.run(request);

  return {
    wake: () => guard.run(request),
    stop() {
      if (stopped) return;
      stopped = true;
      cancel();
      removeVisibility();
    },
  };
}

/**
 * The `RenderEnv` over a real window.
 *
 * Invariants: touches the window only when a member is called; `requestFrame` and
 * `cancelFrame` are `requestAnimationFrame` and `cancelAnimationFrame`; `isVisible` is
 * exactly `document.visibilityState === 'visible'`; `onVisibilityChange` adds one passive
 * `visibilitychange` listener on the document and its removal is idempotent; `viewport` is
 * `{ left: 0, top: 0 }` with the layout viewport's size (`documentElement.clientWidth`
 * and `clientHeight`, which leave out scroll bars, falling back to `innerWidth` and
 * `innerHeight` when they are 0).
 */
export function browserRenderEnv(win: Window = window): RenderEnv {
  return {
    requestFrame: (cb) => win.requestAnimationFrame(cb),
    cancelFrame: (id) => win.cancelAnimationFrame(id),
    isVisible: () => win.document.visibilityState === 'visible',
    onVisibilityChange(listener) {
      const doc = win.document;
      const handler = (): void => listener();
      doc.addEventListener('visibilitychange', handler, { passive: true });
      return once(() => doc.removeEventListener('visibilitychange', handler));
    },
    viewport() {
      const el = win.document.documentElement;
      const width = el.clientWidth > 0 ? el.clientWidth : win.innerWidth;
      const height = el.clientHeight > 0 ? el.clientHeight : win.innerHeight;
      return { left: 0, top: 0, width, height };
    },
  };
}
