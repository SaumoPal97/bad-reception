/**
 * The browser-check fixture's URL parameters, parsed and written back, so every state the
 * page shows can be reproduced from the address bar. Pure: no DOM, clock or storage.
 *
 * | Parameter | Values | Default |
 * |---|---|---|
 * | `mode` | `tv`, `phone`, or the shorthands `tv-player`, `tv-canvas`, `tv-fallback`, `tv-viewport` | `tv` |
 * | `view` | `player`, `canvas`, `fallback`, `viewport` (TV only; wins over a shorthand), or `window` (both modes: the Device around the window) | `player` |
 * | `signal` | 0 to 100, decimals allowed, clamped | 50 |
 * | `calm` | `1` or `0` | `0` |
 * | `mute` | `1` or `0` (the "Mute effects sound" setting) | `0` |
 * | `pixelfilter` | `1` forces the phone SVG filters on (where the run-time check's support facts hold), `0` forces the Pixel_Fallback | not set: production default (filters on, behind the run-time check) |
 * | `seed` | an integer | 1 |
 * | `signoff` | `1`: with `signal=0`, the first frame is at 1 so the Sign_Off plays | `0` |
 */

/** Which renderer the fixture mounts. */
export type FixtureMode = 'tv' | 'phone';

/**
 * The views: the video Picture_Source (`player`), the canvas Picture_Source (`canvas`),
 * the video with frames blocked so the Frame_Fallback shows (`fallback`), the
 * Viewport_Screen with no Picture_Source (`viewport`), and the Device around the whole
 * window with the Whole_Screen_Treatment and the off-air block (`window`, device-frame
 * Requirement 10.3). Only `window` applies in phone mode too.
 */
export type TvView = 'player' | 'canvas' | 'fallback' | 'viewport' | 'window';

export const TV_VIEWS: readonly TvView[] = ['player', 'canvas', 'fallback', 'viewport', 'window'];

/** The Stage_Midpoints, one per stage 0 to 5. */
export const STAGE_MIDPOINTS = [90, 70, 50, 30, 10, 0] as const;

export interface FixtureParams {
  readonly mode: FixtureMode;
  /** The TV view; ignored in phone mode. */
  readonly view: TvView;
  /** The held signal, finite, 0..100. */
  readonly signal: number;
  readonly calm: boolean;
  readonly mute: boolean;
  /**
   * `PhoneRendererOptions.pixelFilter`; undefined leaves the production default, which is
   * the SVG filters on wherever the run-time Pixel_Filter_Check passes.
   */
  readonly pixelFilter: boolean | undefined;
  readonly seed: number;
  /** Play the Sign_Off on load when the signal is 0, instead of opening on the Test_Card. */
  readonly signOff: boolean;
}

export const DEFAULT_PARAMS: FixtureParams = {
  mode: 'tv',
  view: 'player',
  signal: 50,
  calm: false,
  mute: false,
  pixelFilter: undefined,
  seed: 1,
  signOff: false,
};

function isTvView(value: string): value is TvView {
  return (TV_VIEWS as readonly string[]).includes(value);
}

/** `true` for `1`/`true`, `false` for `0`/`false`, otherwise undefined. */
function parseFlag(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const v = raw.trim().toLowerCase();
  if (v === '1' || v === 'true') return true;
  if (v === '0' || v === 'false') return false;
  return undefined;
}

/** A finite number from a parameter, or undefined for a missing, empty or bad value. */
function parseNumber(raw: string | null): number | undefined {
  if (raw === null || raw.trim() === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

/**
 * A signal clamped to 0..100; a non-finite value gives `fallback`.
 *
 * Invariants: pure; the result is finite and in 0..100 whenever `fallback` is.
 */
export function clampSignal(value: number, fallback: number = DEFAULT_PARAMS.signal): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(100, Math.max(0, value));
}

/**
 * Parses a query string (with or without the leading `?`).
 *
 * Invariants: pure and never throws; every missing or malformed parameter takes its value
 * from DEFAULT_PARAMS; `signal` is clamped to 0..100; `seed` is a whole number; a `view`
 * parameter wins over the view in a `tv-…` mode shorthand.
 */
export function parseParams(search: string): FixtureParams {
  const q = new URLSearchParams(search);
  let mode: FixtureMode = DEFAULT_PARAMS.mode;
  let view: TvView = DEFAULT_PARAMS.view;

  const rawMode = (q.get('mode') ?? '').trim().toLowerCase();
  if (rawMode === 'phone') {
    mode = 'phone';
  } else if (rawMode.startsWith('tv-')) {
    const shorthand = rawMode.slice(3);
    if (isTvView(shorthand)) view = shorthand;
  }
  const rawView = (q.get('view') ?? '').trim().toLowerCase();
  if (isTvView(rawView)) view = rawView;
  if (mode === 'phone' && view !== 'window') view = DEFAULT_PARAMS.view;

  const signal = parseNumber(q.get('signal'));
  const seed = parseNumber(q.get('seed'));
  return {
    mode,
    view,
    signal: signal === undefined ? DEFAULT_PARAMS.signal : clampSignal(signal),
    calm: parseFlag(q.get('calm')) ?? DEFAULT_PARAMS.calm,
    mute: parseFlag(q.get('mute')) ?? DEFAULT_PARAMS.mute,
    pixelFilter: parseFlag(q.get('pixelfilter')),
    // `|| 0` turns −0 into 0, so the seed writes back as it was read.
    seed: seed === undefined ? DEFAULT_PARAMS.seed : Math.trunc(seed) || 0,
    signOff: parseFlag(q.get('signoff')) ?? DEFAULT_PARAMS.signOff,
  };
}

/**
 * The canonical query string for a state, starting with `?`.
 *
 * Invariants: pure; `parseParams(formatParams(p))` equals `p` for any `p` that
 * `parseParams` can return; `view` is written only in TV mode; `calm`, `mute` and
 * `signoff` only when on; `pixelfilter` only when set.
 */
export function formatParams(p: FixtureParams): string {
  const q = new URLSearchParams();
  q.set('mode', p.mode);
  if (p.mode === 'tv' || p.view === 'window') q.set('view', p.view);
  q.set('signal', String(p.signal));
  if (p.calm) q.set('calm', '1');
  if (p.mute) q.set('mute', '1');
  if (p.pixelFilter !== undefined) q.set('pixelfilter', p.pixelFilter ? '1' : '0');
  q.set('seed', String(p.seed));
  if (p.signOff) q.set('signoff', '1');
  return `?${q.toString()}`;
}
