import * as fc from 'fast-check';
import type { EngineConfig } from '../../src/engine/config';
import type { DisplayMode, PageOptions } from '../../src/demo/options';
import { STAGE_NAMES, type PageState, type PictureKind } from '../../src/demo/page-model';
import { SAMPLE_POSTS } from '../../src/demo/feed-data';
import { playbackTimes, type PlaybackPhase } from '../../src/demo/playback';
import { anySignalArb } from '../engine/arbitraries';

export { PROPERTY_RUNS, anySignalArb, validConfigArb } from '../engine/arbitraries';
export { signalArb } from '../content/arbitraries';

const DISPLAY_MODES: readonly DisplayMode[] = ['both', 'tv', 'phone'];

/** The option names, case variants, percent-encoded spellings, unknown and empty names. */
const nameArb: fc.Arbitrary<string> = fc.oneof(
  { weight: 6, arbitrary: fc.constantFrom('signal', 'calm', 'mode') },
  {
    weight: 2,
    arbitrary: fc.constantFrom('Signal', 'SIGNAL', 'Calm', 'CALM', 'Mode', 'MODE', 'sIgnal'),
  },
  { weight: 1, arbitrary: fc.constantFrom('%73ignal', 'c%61lm', 'mod%65', 'signal%ZZ') },
  { weight: 1, arbitrary: fc.constantFrom('', 'foo', 'signals', 'mode ', ' calm', 'x') },
  { weight: 1, arbitrary: fc.string({ maxLength: 8 }) },
);

/** One or more ASCII digits, up to 400 of them, so `Number` can overflow to Infinity. */
const digitRunArb: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom('0', '1', '2', '3', '4', '5', '6', '7', '8', '9'),
  minLength: 1,
  maxLength: 400,
});

/** Values that match the Signal_Grammar. */
const grammarValueArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom('45', '+7', '-3', '.5', '12.', '99.5', '100.49', '0', '-0', '100', '+.5'),
  fc.integer({ min: -200, max: 300 }).map(String),
  fc
    .tuple(fc.constantFrom('', '+', '-'), digitRunArb, fc.constantFrom('', '.'), fc.nat(999))
    .map(([sign, digits, dot, fraction]) => `${sign}${digits}${dot}${dot === '.' ? String(fraction) : ''}`),
);

/** Near misses: exponent and hex forms, words, spaces, wide digits and percent escapes. */
const nearMissValueArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom(
    '1e2',
    '0x10',
    'Infinity',
    '-Infinity',
    'NaN',
    ' 45',
    '45 ',
    '4 5',
    '１２',
    '%34%35',
    '%2B5',
    '%ZZ',
    '+',
    '-',
    '.',
    '',
    '+-5',
    '5..',
    '1,5',
  ),
  fc.double().map(String),
);

/** Values for calm and mode, with case and spacing near misses. */
const flagValueArb: fc.Arbitrary<string> = fc.constantFrom(
  '1',
  '0',
  '01',
  'true',
  ' 1',
  '%31',
  'tv',
  'phone',
  'both',
  'TV',
  'Phone',
  'tv ',
  '%74v',
);

const valueArb: fc.Arbitrary<string> = fc.oneof(
  grammarValueArb,
  nearMissValueArb,
  flagValueArb,
  fc.string({ maxLength: 8 }),
);

/** One entry: `name=value`, a bare `name`, or `name=value=more`. */
const entryArb: fc.Arbitrary<string> = fc
  .record({
    name: nameArb,
    value: valueArb,
    form: fc.constantFrom('pair', 'bare', 'extra'),
  })
  .map(({ name, value, form }) => {
    if (form === 'bare') return name;
    if (form === 'extra') return `${name}=${value}=${value}`;
    return `${name}=${value}`;
  });

/**
 * Any Query_String: entries built from option names and values (grammar matches, near
 * misses and junk), joined with `&`, with or without a leading `?`; plus any string.
 */
export const queryStringArb: fc.Arbitrary<string> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc
      .record({
        question: fc.boolean(),
        entries: fc.array(entryArb, { maxLength: 6 }),
      })
      .map(({ question, entries }) => `${question ? '?' : ''}${entries.join('&')}`),
  },
  { weight: 1, arbitrary: fc.string() },
  { weight: 1, arbitrary: fc.string({ unit: 'binary' }) },
);

/** Valid Page_Options: a whole-number signal 0..100 or null, any Calm flag, any mode. */
export const pageOptionsArb: fc.Arbitrary<PageOptions> = fc.record({
  signal: fc.oneof(fc.constant(null), fc.integer({ min: 0, max: 100 })),
  calm: fc.boolean(),
  mode: fc.constantFrom(...DISPLAY_MODES),
});

/** A finite double from min to max, with both ends clamped to the finite range. */
function finiteDoubleIn(min: number, max: number): fc.Arbitrary<number> {
  const low = Math.min(Number.MAX_VALUE, Math.max(-Number.MAX_VALUE, min));
  const high = Math.min(Number.MAX_VALUE, Math.max(low, max));
  return fc.double({ min: low, max: high, noNaN: true });
}

/**
 * Any Playback_Clock reading for one configuration: readings inside each phase, the
 * exact phase boundaries of `playbackTimes(config)` (0, drainMs, holdEndMs and a finite
 * totalMs) and values 1e-9 either side of them, negatives, -0, NaN, ±Infinity and any
 * double. Use with `validConfigArb.chain(...)` so the boundaries follow the config.
 */
export function clockArb(config: EngineConfig): fc.Arbitrary<number> {
  const times = playbackTimes(config);
  const boundaries = [0, times.drainMs, times.holdEndMs, times.totalMs].filter((ms) =>
    Number.isFinite(ms),
  );
  const edges = boundaries.flatMap((ms) => [ms - 1e-9, ms, ms + 1e-9]);
  const refillEndMs = Number.isFinite(times.totalMs) ? times.totalMs : times.holdEndMs * 4;
  return fc.oneof(
    { weight: 3, arbitrary: fc.constantFrom(...edges) },
    { weight: 2, arbitrary: finiteDoubleIn(0, times.drainMs) },
    { weight: 2, arbitrary: finiteDoubleIn(times.drainMs, times.holdEndMs) },
    { weight: 2, arbitrary: finiteDoubleIn(times.holdEndMs, refillEndMs) },
    { weight: 1, arbitrary: finiteDoubleIn(refillEndMs, refillEndMs * 2) },
    { weight: 1, arbitrary: finiteDoubleIn(-1e9, 0) },
    { weight: 1, arbitrary: fc.constantFrom(NaN, Infinity, -Infinity, -0, -1e-9) },
    { weight: 1, arbitrary: fc.double() },
  );
}

/** One animation-frame call to `stepPlaybackClock`. */
export interface FrameCall {
  readonly nowMs: number;
  readonly visible: boolean;
}

/** How a frame time moves: by an amount from the last finite time, or to any value. */
type FrameMove = { readonly by: number } | { readonly at: number };

const frameMoveArb: fc.Arbitrary<FrameMove> = fc.oneof(
  { weight: 6, arbitrary: fc.double({ min: 0, max: 40, noNaN: true }).map((by) => ({ by })) },
  { weight: 2, arbitrary: fc.constant({ by: 0 }) },
  {
    weight: 2,
    arbitrary: fc.double({ min: 250, max: 3_600_000, noNaN: true }).map((by) => ({ by })),
  },
  {
    weight: 2,
    arbitrary: fc.double({ min: -3_600_000, max: -1e-6, noNaN: true }).map((by) => ({ by })),
  },
  { weight: 1, arbitrary: fc.constantFrom(NaN, Infinity, -Infinity).map((at) => ({ at })) },
  { weight: 1, arbitrary: fc.double().map((at) => ({ at })) },
);

/**
 * A sequence of animation-frame calls: small forward steps, repeated times, long gaps,
 * backwards jumps, NaN, ±Infinity and any double, each visible or hidden (mostly
 * visible), starting from a realistic or any finite frame time.
 */
export const frameSequenceArb: fc.Arbitrary<readonly FrameCall[]> = fc
  .record({
    startMs: fc.oneof(
      fc.constantFrom(0, 16.7, 1_000_000),
      fc.double({ min: -1e12, max: 1e12, noNaN: true }),
    ),
    steps: fc.array(
      fc.record({
        move: frameMoveArb,
        visible: fc.oneof(
          { weight: 4, arbitrary: fc.constant(true) },
          { weight: 1, arbitrary: fc.constant(false) },
        ),
      }),
      { maxLength: 60 },
    ),
  })
  .map(({ startMs, steps }) => {
    let baseMs = startMs;
    return steps.map(({ move, visible }): FrameCall => {
      const nowMs = 'by' in move ? baseMs + move.by : move.at;
      if (Number.isFinite(nowMs)) {
        baseMs = nowMs;
      }
      return { nowMs, visible };
    });
  });

/** One frame's call to `announceStage`: the wanted text and the frame time. */
export interface AnnounceCall {
  readonly want: string;
  readonly nowMs: number;
}

/** The six Stage_Announcer texts, "Stage: <Stage_Name>", one per stage. */
const ANNOUNCE_TEXTS: readonly string[] = STAGE_NAMES.map((name) => `Stage: ${name}`);

/** How far the frame time moves: not at all, inside 1000 ms, at its edge, or beyond it. */
const announceGapArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 2, arbitrary: fc.constant(0) },
  { weight: 4, arbitrary: fc.double({ min: 0, max: 999.999, noNaN: true }) },
  { weight: 2, arbitrary: fc.constantFrom(16.7, 999, 999.999, 1000, 1000.001, 1001) },
  { weight: 2, arbitrary: fc.double({ min: 1000, max: 600_000, noNaN: true }) },
);

/** The wanted text at each call: mostly the previous one again, otherwise any stage text. */
const announceWantArb: fc.Arbitrary<string | null> = fc.oneof(
  { weight: 3, arbitrary: fc.constant(null) },
  { weight: 2, arbitrary: fc.constantFrom(...ANNOUNCE_TEXTS) },
);

/**
 * A sequence of (wanted text, frame time) pairs for the Stage_Announcer, with
 * non-decreasing finite times: repeated texts, flips between stage texts inside
 * 1000 ms, gaps at exactly 999, 1000 and 1001 ms, and gaps far beyond 1000 ms. Starts
 * from a realistic or any large finite frame time.
 */
export const announceSequenceArb: fc.Arbitrary<readonly AnnounceCall[]> = fc
  .record({
    startMs: fc.oneof(
      fc.constantFrom(0, 16.7, 1_000_000),
      fc.double({ min: -1e9, max: 1e9, noNaN: true }),
    ),
    firstWant: fc.constantFrom(...ANNOUNCE_TEXTS),
    steps: fc.array(fc.record({ gap: announceGapArb, want: announceWantArb }), {
      maxLength: 60,
    }),
  })
  .map(({ startMs, firstWant, steps }) => {
    let nowMs = startMs;
    let want = firstWant;
    const calls: AnnounceCall[] = [{ want, nowMs }];
    for (const step of steps) {
      nowMs += step.gap;
      want = step.want ?? want;
      calls.push({ want, nowMs });
    }
    return calls;
  });

const PLAYBACK_PHASES: readonly PlaybackPhase[] = ['drain', 'hold', 'refill', 'done'];
const PICTURE_KINDS: readonly PictureKind[] = ['pending', 'video', 'canvas'];

/**
 * Any Page_State: the Demo_Signal from `anySignalArb` (stage boundaries, NaN, ±Infinity,
 * out of range and any double), any Playback phase or null, every switch and
 * reduced-motion combination, any Display_Mode and any picture kind.
 */
export const pageStateArb: fc.Arbitrary<PageState> = fc.record({
  demoSignal: anySignalArb,
  playback: fc.constantFrom<PlaybackPhase | null>(null, ...PLAYBACK_PHASES),
  calmSwitch: fc.boolean(),
  soundSwitch: fc.boolean(),
  reducedMotion: fc.boolean(),
  mode: fc.constantFrom(...DISPLAY_MODES),
  picture: fc.constantFrom(...PICTURE_KINDS),
});

/**
 * Any account handle for `avatarShapes`: the nine Sample_Post handles, handle-like
 * strings, any string, and strings of any UTF-16 code units (lone surrogates included).
 */
export const handleArb: fc.Arbitrary<string> = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(...SAMPLE_POSTS.map((post) => post.handle)) },
  {
    weight: 2,
    arbitrary: fc
      .string({
        unit: fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789._'),
        maxLength: 20,
      })
      .map((name) => `@${name}`),
  },
  { weight: 2, arbitrary: fc.string() },
  { weight: 1, arbitrary: fc.string({ unit: 'binary' }) },
  {
    weight: 1,
    arbitrary: fc.string({
      unit: fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code)),
    }),
  },
);

const ALNUM = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const REPO_CHARS = `${ALNUM}._-`;

/** One run of letters and digits, upper case included. */
const ownerSegmentArb: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom(...ALNUM),
  minLength: 1,
  maxLength: 8,
});

/**
 * A GitHub owner in its allowed form: 1 to 39 letters and digits (upper case included)
 * with single hyphens only between them. Includes the 1- and 39-character extremes.
 */
export const ownerArb: fc.Arbitrary<string> = fc.oneof(
  {
    weight: 1,
    arbitrary: fc.constantFrom('a', 'Z', 'Ghost-Owner', 'SaumoPal97', 'a1-b2-c3', 'x'.repeat(39)),
  },
  {
    weight: 6,
    arbitrary: fc
      .array(ownerSegmentArb, { minLength: 1, maxLength: 5 })
      .map((segments) => segments.join('-'))
      .filter((owner) => owner.length <= 39),
  },
);

/**
 * A GitHub repository name in its allowed form: 1 to 100 letters, digits, `.`, `_` and
 * `-`, never `.` or `..`. Names ending in `.github.io` (any case) are left out, so the
 * name is valid with every owner from `ownerArb`.
 */
export const repoArb: fc.Arbitrary<string> = fc.oneof(
  {
    weight: 1,
    arbitrary: fc.constantFrom(
      'bad-reception',
      'Repo.Name',
      '.github',
      '_x',
      '-',
      '...',
      'a.b_c-d',
      'r'.repeat(100),
    ),
  },
  {
    weight: 6,
    arbitrary: fc
      .string({ unit: fc.constantFrom(...REPO_CHARS), minLength: 1, maxLength: 100 })
      .filter(
        (repo) => repo !== '.' && repo !== '..' && !repo.toLowerCase().endsWith('.github.io'),
      ),
  },
);

/** Flips the case of every other letter, so `a.github.io` becomes `A.gItHuB.Io`. */
function mixCase(text: string): string {
  return [...text].map((ch, i) => (i % 2 === 0 ? ch.toUpperCase() : ch.toLowerCase())).join('');
}

/**
 * Strings that are neither "" nor a valid REPO_URL: a valid address with a trailing
 * slash, query, fragment, extra path segment, `http:` or another host; an empty or
 * over-long owner or repository; an owner with a leading, trailing or doubled hyphen or
 * another character; a repository of `.`, `..`, a disallowed character or
 * `<owner>.github.io` in any case; and junk that does not start with
 * `https://github.com/`.
 */
export const badRepoUrlArb: fc.Arbitrary<string> = fc.oneof(
  fc
    .record({
      owner: ownerArb,
      repo: repoArb,
      fault: fc.constantFrom(
        'slash',
        'query',
        'fragment',
        'segment',
        'http',
        'host',
        'upperHost',
        'wwwHost',
        'lookalikeHost',
        'gitlab',
      ),
    })
    .map(({ owner, repo, fault }) => {
      const path = `${owner}/${repo}`;
      switch (fault) {
        case 'slash':
          return `https://github.com/${path}/`;
        case 'query':
          return `https://github.com/${path}?tab=readme`;
        case 'fragment':
          return `https://github.com/${path}#readme`;
        case 'segment':
          return `https://github.com/${path}/tree`;
        case 'http':
          return `http://github.com/${path}`;
        case 'host':
          return `https://example.com/${path}`;
        case 'upperHost':
          return `https://GitHub.com/${path}`;
        case 'wwwHost':
          return `https://www.github.com/${path}`;
        case 'lookalikeHost':
          return `https://github.com.example.com/${path}`;
        default:
          return `https://gitlab.com/${path}`;
      }
    }),
  fc
    .record({
      owner: ownerArb,
      repo: repoArb,
      fault: fc.constantFrom(
        'emptyOwner',
        'emptyRepo',
        'noRepo',
        'longOwner',
        'longRepo',
        'leadingHyphen',
        'trailingHyphen',
        'doubleHyphen',
        'ownerChar',
        'dot',
        'dotDot',
        'repoChar',
        'userSite',
        'userSiteMixed',
      ),
    })
    .map(({ owner, repo, fault }) => {
      const base = 'https://github.com/';
      switch (fault) {
        case 'emptyOwner':
          return `${base}/${repo}`;
        case 'emptyRepo':
          return `${base}${owner}/`;
        case 'noRepo':
          return `${base}${owner}`;
        case 'longOwner':
          return `${base}${'o'.repeat(40)}/${repo}`;
        case 'longRepo':
          return `${base}${owner}/${'r'.repeat(101)}`;
        case 'leadingHyphen':
          return `${base}-${owner}/${repo}`;
        case 'trailingHyphen':
          return `${base}${owner}-/${repo}`;
        case 'doubleHyphen':
          return `${base}a--${owner}/${repo}`;
        case 'ownerChar':
          return `${base}${owner}_x/${repo}`;
        case 'dot':
          return `${base}${owner}/.`;
        case 'dotDot':
          return `${base}${owner}/..`;
        case 'repoChar':
          return `${base}${owner}/${repo}~`;
        case 'userSite':
          return `${base}${owner}/${owner}.github.io`;
        default:
          return `${base}${owner}/${mixCase(`${owner}.github.io`)}`;
      }
    }),
  fc.string().filter((text) => text !== '' && !text.startsWith('https://github.com/')),
  fc
    .string({ unit: 'binary', minLength: 1 })
    .filter((text) => !text.startsWith('https://github.com/')),
);
