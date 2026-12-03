/**
 * The Scene_Model of the Broadcast: the late-night programme of an invented local channel,
 * as plain shape lists (Requirement 10). `painter.ts` turns the shapes into pixels on the
 * Broadcast_Canvas; every geometry and colour decision is made here, so it is tested in
 * Node.
 *
 * The picture, back to front: a stepped indigo-to-violet sky; a field of fixed stars;
 * a large warm moon with a soft halo and craters; layered teal hills with moonlit ridge
 * lines and a small town of crooked roofs with lit windows and pumpkins; three silvery
 * clouds drifting left to right at three depths; a small friendly ghost floating across;
 * and a 1980s lower-third caption bar ("CH 13 HOLLOWMERE" over "Moon Watch, live till
 * dawn") with a teal stripe and a crescent mark of our own.
 *
 * Flash safety (Requirement 10.7, 18.2). Nothing blinks and there is no "LIVE" lamp. The
 * sky, stars, moon, hills and caption never change. Each cloud keeps one colour and one
 * alpha and only moves, so its composited luminance never changes; the fastest (cloud-c)
 * moves 940 px per 12 000 ms, about 26 px per 333 ms. The ghost moves 840 px per
 * 12 000 ms (about 23 px per 333 ms) and bobs 8 px; its only changing value is its alpha,
 * 0.7 + 0.1 × sin(2πp / 6000), which changes by at most 0.1 × 2π × 333 / 6000 ≈ 0.035
 * per 333 ms. The ghost colour composited over the sky changes luminance by at most about
 * 1.3 × the alpha change (the steepest slope of the sRGB curve at these values), so about
 * 0.045, under the 0.1 limit. The ghost with its glow fits a 96 × 108 px box, 3.4% of the
 * picture.
 *
 * Pure: no DOM, Chrome, timer, clock or random source. The star field comes from a fixed
 * integer generator run once when the module loads.
 */

import { PAGE_PALETTE } from './palette';
import type { Rgb } from '../content/shared/colour';
import type { Shape, ShapeColour } from './shapes';

/**
 * The Broadcast_Canvas size in pixels: 640 × 480, a 4:3 picture (Requirement 10.8).
 *
 * Invariants: frozen; width 640, height 480.
 */
export const BROADCAST_SIZE: { readonly width: 640; readonly height: 480 } = Object.freeze({
  width: 640,
  height: 480,
} as const);

/**
 * The Broadcast_Loop: 24 000 ms (Requirement 10.3, 10.4).
 *
 * Invariants: a whole number from 10 000 to 60 000; every period in the scene (clouds
 * 24 000 or 12 000 ms, the ghost crossing 12 000 ms, the bob and alpha 6000 ms) divides it.
 */
export const BROADCAST_LOOP_MS = 24_000;

/**
 * The Scene_Model time of the calm still frame (Requirement 10.9).
 *
 * Invariants: at this time the ghost's centre is at the middle of the picture and the
 * ghost, glow included, lies fully inside it.
 */
export const CALM_SCENE_MS = 12_000;

/**
 * The lower-third caption: an invented channel and programme (Requirement 10.5).
 *
 * Invariants: frozen; every character of both lines has a glyph in `GLYPHS`; neither
 * line names a real broadcaster, network or place.
 */
export const CAPTION: {
  readonly channel: 'CH 13 HOLLOWMERE';
  readonly programme: 'Moon Watch, live till dawn';
} = Object.freeze({
  channel: 'CH 13 HOLLOWMERE',
  programme: 'Moon Watch, live till dawn',
} as const);

/** One named element of the scene and the shapes that draw it. */
export interface SceneElement {
  readonly name:
    | 'sky'
    | 'stars'
    | 'moon'
    | 'hills'
    | 'cloud-a'
    | 'cloud-b'
    | 'cloud-c'
    | 'ghost'
    | 'caption';
  /** The element's main colour, from the Page_Palette. */
  readonly colour: Rgb;
  /** 0..1: the element's opacity over the sky. */
  readonly alpha: number;
  /** The shapes that draw the element, back to front. */
  readonly shapes: readonly Shape[];
}

// ---------------------------------------------------------------------------------------
// Shape helpers

type Point = readonly [number, number];

function rect(x: number, y: number, w: number, h: number, colour: ShapeColour, alpha = 1): Shape {
  return { kind: 'rect', x, y, w, h, colour, alpha };
}

function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  colour: ShapeColour,
  alpha = 1,
): Shape {
  return { kind: 'ellipse', cx, cy, rx, ry, colour, alpha };
}

function polygon(points: readonly Point[], colour: ShapeColour, alpha = 1): Shape {
  return { kind: 'polygon', points, colour, alpha };
}

function text(
  x: number,
  y: number,
  scale: number,
  value: string,
  colour: ShapeColour,
  alpha = 1,
): Shape {
  return { kind: 'text', x, y, scale, text: value, colour, alpha };
}

function element(
  name: SceneElement['name'],
  colour: ShapeColour,
  alpha: number,
  shapes: readonly Shape[],
): SceneElement {
  return { name, colour: PAGE_PALETTE[colour], alpha, shapes };
}

const W = BROADCAST_SIZE.width;
const H = BROADCAST_SIZE.height;
const TAU = 2 * Math.PI;

// ---------------------------------------------------------------------------------------
// Fixed elements: sky, stars, moon, hills and town, caption

/** Five sky bands, top to bottom, with dithered steps where two bands meet. */
function skyShapes(): Shape[] {
  const bands: readonly ShapeColour[] = ['sky-1', 'sky-2', 'sky-3', 'sky-4', 'sky-5'];
  const step = 64;
  const shapes: Shape[] = [];
  bands.forEach((colour, i) => {
    const top = i * step;
    const bottom = i === bands.length - 1 ? H : top + step;
    shapes.push(rect(0, top, W, bottom - top, colour));
  });
  // Each band reaches up into the one above in two fading steps, like a stepped gradient.
  for (let i = 1; i < bands.length; i++) {
    const colour = bands[i] ?? 'sky-5';
    const edge = i * step;
    shapes.push(rect(0, edge - 24, W, 12, colour, 0.25));
    shapes.push(rect(0, edge - 12, W, 12, colour, 0.5));
  }
  return shapes;
}

const MOON_X = 488;
const MOON_Y = 108;
const MOON_R = 46;

/** About fifty fixed stars from a fixed integer generator; a few are four-point sparkles. */
function starShapes(): Shape[] {
  let seed = 0x5eed1e5;
  const next = (): number => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const alphas = [0.45, 0.6, 0.75, 0.9] as const;
  const shapes: Shape[] = [];
  let placed = 0;
  for (let tries = 0; placed < 52 && tries < 500; tries++) {
    const x = 6 + Math.floor(next() * 628);
    const y = 6 + Math.floor(next() * 244);
    const kind = next();
    const alpha = alphas[Math.floor(next() * alphas.length)] ?? 0.6;
    const dx = x - MOON_X;
    const dy = y - MOON_Y;
    if (dx * dx + dy * dy < 72 * 72) continue; // the moon and its inner halo
    if (kind < 0.1) {
      shapes.push(rect(x - 4, y, 9, 1, 'star', alpha * 0.6));
      shapes.push(rect(x, y - 4, 1, 9, 'star', alpha * 0.6));
      shapes.push(rect(x - 1, y - 1, 3, 3, 'star', alpha));
    } else if (kind < 0.5) {
      shapes.push(rect(x, y, 2, 2, 'star', alpha));
    } else {
      shapes.push(rect(x, y, 1, 1, 'star', alpha));
    }
    placed++;
  }
  return shapes;
}

function moonShapes(): Shape[] {
  return [
    ellipse(MOON_X, MOON_Y, 112, 112, 'moon-halo', 0.04),
    ellipse(MOON_X, MOON_Y, 92, 92, 'moon-halo', 0.06),
    ellipse(MOON_X, MOON_Y, 76, 76, 'moon-halo', 0.08),
    ellipse(MOON_X, MOON_Y, 62, 62, 'moon-halo', 0.11),
    ellipse(MOON_X, MOON_Y, MOON_R, MOON_R, 'moon'),
    ellipse(MOON_X - 14, MOON_Y - 10, 11, 9, 'moon-shade', 0.7),
    ellipse(MOON_X + 13, MOON_Y + 9, 8, 7, 'moon-shade', 0.65),
    ellipse(MOON_X - 6, MOON_Y + 21, 5, 4, 'moon-shade', 0.6),
    ellipse(MOON_X + 19, MOON_Y - 17, 4, 4, 'moon-shade', 0.6),
    ellipse(MOON_X - 25, MOON_Y + 10, 3, 3, 'moon-shade', 0.55),
  ];
}

const FAR_RIDGE: readonly Point[] = [
  [0, 286],
  [60, 270],
  [130, 280],
  [200, 258],
  [280, 276],
  [360, 262],
  [430, 282],
  [520, 254],
  [590, 270],
  [640, 262],
];

const NEAR_RIDGE: readonly Point[] = [
  [0, 340],
  [80, 326],
  [170, 334],
  [260, 322],
  [350, 338],
  [440, 330],
  [540, 344],
  [640, 330],
];

/** The ground below a ridge, down to the bottom of the picture. */
function groundBelow(ridge: readonly Point[]): Point[] {
  return [...ridge, [W, H], [0, H]];
}

/** A thin band along a ridge, `thickness` px deep. */
function ridgeLine(ridge: readonly Point[], thickness: number): Point[] {
  const back = [...ridge].reverse().map(([x, y]): Point => [x, y + thickness]);
  return [...ridge, ...back];
}

/** The line where the town's walls meet the ground. */
const TOWN_BASE = 352;

/** One house: a wall and a roof, its peak at (peakX, peak), so roofs can lean. */
function house(x: number, w: number, wallTop: number, peakX: number, peak: number): Shape[] {
  return [
    rect(x, wallTop, w, TOWN_BASE - wallTop, 'town'),
    polygon(
      [
        [x - 2, wallTop],
        [peakX, peak],
        [x + w + 2, wallTop],
      ],
      'town',
    ),
  ];
}

function hillShapes(): Shape[] {
  return [
    polygon(groundBelow(FAR_RIDGE), 'hill-far'),
    polygon(ridgeLine(FAR_RIDGE, 3), 'hill-line', 0.85),
    polygon(groundBelow(NEAR_RIDGE), 'hill-near'),
    polygon(ridgeLine(NEAR_RIDGE, 2), 'hill-line', 0.5),
    // The town of Hollowmere, on the near hill.
    ...house(96, 34, 318, 113, 302),
    ...house(134, 26, 324, 140, 308),
    rect(176, 284, 10, 30, 'town'), // church steeple
    polygon(
      [
        [174, 284],
        [181, 266],
        [188, 284],
      ],
      'town',
    ),
    ...house(166, 30, 312, 181, 300),
    ...house(202, 40, 322, 222, 304),
    rect(266, 298, 6, 14, 'town'), // chimney, behind its roof
    ...house(248, 28, 316, 262, 300),
    ...house(282, 36, 326, 300, 312),
    ...house(556, 22, 330, 567, 318), // a lone farmhouse on the right
    // Lit windows.
    rect(102, 326, 6, 7, 'window-glow', 0.95),
    rect(118, 326, 6, 7, 'window-glow', 0.8),
    rect(110, 340, 6, 7, 'window-glow', 0.9),
    rect(142, 332, 6, 7, 'window-glow', 0.85),
    ellipse(181, 324, 4, 4, 'window-glow', 0.9),
    rect(177, 338, 8, 14, 'window-glow', 0.6),
    rect(208, 330, 7, 7, 'window-glow', 0.95),
    rect(227, 330, 7, 7, 'window-glow', 0.75),
    rect(219, 311, 5, 6, 'window-glow', 0.85),
    rect(256, 326, 6, 8, 'window-glow', 0.9),
    rect(288, 334, 6, 6, 'window-glow', 0.8),
    rect(306, 334, 6, 6, 'window-glow', 0.95),
    rect(563, 337, 6, 6, 'window-glow', 0.9),
    // Pumpkins on the doorsteps.
    ellipse(130, 349, 6, 4, 'pumpkin'),
    ellipse(278, 350, 5, 4, 'pumpkin'),
    ellipse(548, 350, 5, 4, 'pumpkin'),
  ];
}

function captionShapes(): Shape[] {
  return [
    rect(44, 442, 560, 4, 'town', 0.5), // drop shadow
    rect(40, 375, 560, 5, 'caption-stripe'),
    rect(40, 380, 560, 62, 'caption-bar'),
    rect(40, 380, 10, 62, 'caption-stripe'),
    text(64, 389, 3, CAPTION.channel, 'amber'),
    text(64, 418, 2, CAPTION.programme, 'caption-text'),
    // The channel's own mark: a crescent moon cut from a disc.
    ellipse(566, 411, 14, 14, 'moon'),
    ellipse(572, 406, 12, 12, 'caption-bar'),
  ];
}

const SKY = element('sky', 'sky-3', 1, Object.freeze(skyShapes()));
const STARS = element('stars', 'star', 0.75, Object.freeze(starShapes()));
const MOON = element('moon', 'moon', 1, Object.freeze(moonShapes()));
const HILLS = element('hills', 'hill-far', 1, Object.freeze(hillShapes()));
const CAPTION_ELEMENT = element('caption', 'caption-bar', 1, Object.freeze(captionShapes()));

// ---------------------------------------------------------------------------------------
// Clouds

/** One puff of a cloud: offset from the cloud centre, radii and tone. */
type Puff = readonly [dx: number, dy: number, rx: number, ry: number, colour: ShapeColour];

/** A long thin streak, for the far cloud. Half width 110. */
const STREAK: readonly Puff[] = [
  [-30, 10, 80, 7, 'cloud'],
  [0, 0, 110, 9, 'cloud-light'],
  [50, -6, 60, 6, 'cloud-light'],
];

/** A puffy cumulus: flat shadowed underside, body, lit tops. Half width 108. */
const CUMULUS: readonly Puff[] = [
  [0, 18, 96, 16, 'cloud-shadow'],
  [-82, 14, 26, 14, 'cloud'],
  [-50, 6, 44, 26, 'cloud'],
  [-8, -6, 52, 36, 'cloud'],
  [44, 4, 46, 28, 'cloud'],
  [80, 14, 28, 16, 'cloud'],
  [-52, -6, 26, 12, 'cloud-light'],
  [-14, -22, 34, 16, 'cloud-light'],
  [36, -10, 28, 14, 'cloud-light'],
];

/** One drifting cloud. `halfWidth` exceeds the cloud's widest puff, so it wraps unseen. */
interface CloudSpec {
  readonly name: 'cloud-a' | 'cloud-b' | 'cloud-c';
  readonly puffs: readonly Puff[];
  readonly scale: number;
  readonly mirror: boolean;
  readonly y: number;
  readonly halfWidth: number;
  readonly periodMs: 24_000 | 12_000;
  readonly offsetMs: number;
  readonly alpha: number;
}

const CLOUDS: readonly CloudSpec[] = [
  // Far: a faint streak high up, slow.
  {
    name: 'cloud-a',
    puffs: STREAK,
    scale: 1,
    mirror: false,
    y: 58,
    halfWidth: 120,
    periodMs: 24_000,
    offsetMs: 16_000,
    alpha: 0.55,
  },
  // Middle: a cumulus at the moon's height, so it passes in front of the moon.
  {
    name: 'cloud-b',
    puffs: CUMULUS,
    scale: 1,
    mirror: false,
    y: 126,
    halfWidth: 115,
    periodMs: 24_000,
    offsetMs: 3_000,
    alpha: 1,
  },
  // Near: a bigger mirrored cumulus lower down, twice as fast.
  {
    name: 'cloud-c',
    puffs: CUMULUS,
    scale: 1.3,
    mirror: true,
    y: 198,
    halfWidth: 150,
    periodMs: 12_000,
    offsetMs: 4_000,
    alpha: 1,
  },
];

/**
 * A cloud at phase p. The centre runs from `halfWidth` left of the picture to `halfWidth`
 * right of it once per period, so the wrap happens while the cloud is out of sight.
 */
function cloudAt(spec: CloudSpec, p: number): SceneElement {
  const q = (p + spec.offsetMs) % spec.periodMs;
  const cx = -spec.halfWidth + (q * (W + 2 * spec.halfWidth)) / spec.periodMs;
  const sign = spec.mirror ? -1 : 1;
  const shapes = spec.puffs.map(([dx, dy, rx, ry, colour]) =>
    ellipse(
      cx + sign * dx * spec.scale,
      spec.y + dy * spec.scale,
      rx * spec.scale,
      ry * spec.scale,
      colour,
      spec.alpha,
    ),
  );
  return element(spec.name, 'cloud', spec.alpha, shapes);
}

// ---------------------------------------------------------------------------------------
// Ghost

/** The ghost-width used for its path: wider than the ghost with its glow (96 px). */
const GHOST_WIDTH = 100;

/** The ghost crosses the picture once every 12 000 ms, twice per Broadcast_Loop. */
const GHOST_CROSSING_MS = 12_000;

/** Shifts the crossing so the ghost is centred at phase 0 and at CALM_SCENE_MS. */
const GHOST_OFFSET_MS = 6_000;

/** The bob and the alpha period. */
const GHOST_BOB_MS = 6_000;

const GHOST_Y = 236;
const GHOST_BOB_PX = 8;

/** The ghost's domed head: the upper half of an ellipse, left to right. */
const GHOST_DOME: readonly Point[] = Array.from({ length: 13 }, (_, k): Point => {
  const angle = Math.PI + (k * Math.PI) / 12;
  return [28 * Math.cos(angle), -6 + 30 * Math.sin(angle)];
});

/** The ghost's sides and wavy hem, right to left: four scallops across 56 px. */
const GHOST_HEM: readonly Point[] = Array.from({ length: 25 }, (_, i): Point => {
  return [28 - (i * 56) / 24, 28 + 4 * Math.cos((i * Math.PI) / 3)];
});

function ghostAt(p: number): SceneElement {
  const q = (p + GHOST_OFFSET_MS) % GHOST_CROSSING_MS;
  const gx = -GHOST_WIDTH + (q * (W + 2 * GHOST_WIDTH)) / GHOST_CROSSING_MS;
  const wave = Math.sin((TAU * p) / GHOST_BOB_MS);
  const gy = GHOST_Y + GHOST_BOB_PX * wave;
  const alpha = 0.7 + 0.1 * wave;
  const body = [...GHOST_DOME, ...GHOST_HEM].map(([dx, dy]): Point => [gx + dx, gy + dy]);
  return element('ghost', 'ghost', alpha, [
    ellipse(gx, gy - 2, 48, 54, 'ghost-glow', alpha * 0.14),
    ellipse(gx, gy - 2, 40, 46, 'ghost-glow', alpha * 0.18),
    polygon(body, 'ghost', alpha),
    ellipse(gx - 10, gy - 10, 4, 6, 'ghost-eye', 0.9),
    ellipse(gx + 10, gy - 10, 4, 6, 'ghost-eye', 0.9),
    ellipse(gx, gy + 6, 4, 3, 'ghost-eye', 0.7),
  ]);
}

// ---------------------------------------------------------------------------------------

/** The whole-number phase of a time in the Broadcast_Loop: 0 to L − 1, never −0. */
function phaseOf(t: number): number {
  const whole = typeof t === 'number' && Number.isFinite(t) ? Math.floor(t) : 0;
  return ((whole % BROADCAST_LOOP_MS) + BROADCAST_LOOP_MS) % BROADCAST_LOOP_MS;
}

/**
 * The Broadcast at a time (the Scene_Model).
 *
 * Invariants:
 * - pure and total: never throws for any number; uses no DOM, timer, clock or random
 *   source; NaN and ±Infinity count as 0; the time is first reduced to a whole-number
 *   phase p = ((floor(t) mod L) + L) mod L with L = BROADCAST_LOOP_MS, and every value
 *   is a function of p alone, so sceneAt(t) deep-equals sceneAt(t + L) for every
 *   whole-number t with |t| + L <= Number.MAX_SAFE_INTEGER;
 * - elements are returned back to front in the fixed order sky, stars, moon, hills,
 *   cloud-a, cloud-b, cloud-c, ghost, caption; every colour comes from the Page_Palette;
 * - the sky, stars, moon, hills and caption never change; each cloud keeps its colour and
 *   alpha and drifts left to right, wrapping once (24 000 ms) or twice (12 000 ms) per
 *   loop while out of sight;
 * - the ghost's centre moves from one ghost-width left of the picture to one ghost-width
 *   right of it every 12 000 ms, twice per loop, so every 24 000 ms window holds a whole
 *   crossing from wholly left to wholly right; it bobs 8 px with a 6000 ms period and has
 *   an alpha of 0.7 + 0.1 × sin(2πp / 6000);
 * - no element's composite luminance (its colour over the sky at its alpha) changes by
 *   more than 0.1 between any two times 333 ms apart;
 * - the ghost covers at most 6% of the picture (its shapes fit 96 × 108 px), and at
 *   CALM_SCENE_MS it lies fully inside the picture.
 */
export function sceneAt(t: number): readonly SceneElement[] {
  const p = phaseOf(t);
  const clouds = CLOUDS.map((c) => cloudAt(c, p));
  return [SKY, STARS, MOON, HILLS, ...clouds, ghostAt(p), CAPTION_ELEMENT];
}
