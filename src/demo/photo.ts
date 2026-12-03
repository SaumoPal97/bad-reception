/**
 * The Feed_Photos: four small flat illustrations drawn in code from layered shapes
 * (Requirement 11.4, 18.5). `feed.ts` paints them on a PHOTO_SIZE canvas and shows each
 * as an `img` with a `data:` or `blob:` address, so the Phone_Renderer's image reveal
 * applies to them.
 *
 * Units: 0..1 in each direction, x across the 480 pixel width and y down the 360 pixel
 * height. A round thing therefore has `rx` = 0.75 × `ry` (see `disc`). Shapes that reach
 * an edge are written as polygons with literal 0 and 1 corners, so no sum of floating
 * point numbers can step past the box.
 *
 * Pure: no DOM, Chrome, timer, clock or random source.
 */

import type { PhotoKind } from './feed-data';
import type { Shape, ShapeColour } from './shapes';

/**
 * Each Feed_Photo's raster size in pixels.
 *
 * Invariants: frozen; 480 wide and 360 high (4:3), at least 64 × 64 (Requirement 11.4).
 */
export const PHOTO_SIZE: { readonly width: 480; readonly height: 360 } = Object.freeze({
  width: 480,
  height: 360,
} as const);

type Point = readonly [number, number];

/** Width of one height unit in width units: 360 / 480. */
const ROUND = PHOTO_SIZE.height / PHOTO_SIZE.width;

function box(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  colour: ShapeColour,
  alpha = 1,
): Shape {
  return { kind: 'rect', x: x0, y: y0, w: x1 - x0, h: y1 - y0, colour, alpha };
}

function poly(points: readonly Point[], colour: ShapeColour, alpha = 1): Shape {
  return { kind: 'polygon', points, colour, alpha };
}

function oval(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  colour: ShapeColour,
  alpha = 1,
): Shape {
  return { kind: 'ellipse', cx, cy, rx, ry, colour, alpha };
}

/** A circle on the 4:3 picture: `r` is the radius in height units. */
function disc(cx: number, cy: number, r: number, colour: ShapeColour, alpha = 1): Shape {
  return oval(cx, cy, r * ROUND, r, colour, alpha);
}

/** A thin band along a path: the path, then the path back shifted by (`dx`, `dy`). */
function strip(
  points: readonly Point[],
  dx: number,
  dy: number,
  colour: ShapeColour,
  alpha = 1,
): Shape {
  const back = [...points].reverse().map(([x, y]): Point => [x + dx, y + dy]);
  return poly([...points, ...back], colour, alpha);
}

/** A band from the given height to the bottom edge, across the whole width. */
function lowerBand(y: number, colour: ShapeColour, alpha: number): Shape {
  return poly(
    [
      [0, y],
      [1, y],
      [1, 1],
      [0, 1],
    ],
    colour,
    alpha,
  );
}

/** The backdrop: a rect filling the unit box exactly. */
function fill(colour: ShapeColour): Shape {
  return { kind: 'rect', x: 0, y: 0, w: 1, h: 1, colour, alpha: 1 };
}

// ---- Moon over roofs ----

/** One front house: its silhouette, moonlit roof edge, and a chimney with a cap. */
function house(
  outline: readonly Point[],
  roof: readonly Point[],
  chimney: readonly Point[] | null,
  cap: readonly Point[] | null,
): Shape[] {
  const shapes: Shape[] = [poly(outline, 'photo-roof'), strip(roof, 0, 0.014, 'photo-chimney')];
  if (chimney !== null) shapes.push(poly(chimney, 'photo-roof'));
  if (cap !== null) shapes.push(poly(cap, 'photo-chimney'));
  return shapes;
}

/** A lit window with a cross of glazing bars and a soft glow round it. */
function litWindow(x0: number, y0: number, x1: number, y1: number, alpha: number): Shape[] {
  const midX = (x0 + x1) / 2;
  const midY = (y0 + y1) / 2;
  return [
    box(x0 - 0.01, y0 - 0.01, x1 + 0.01, y1 + 0.01, 'window-glow', alpha * 0.25),
    box(x0, y0, x1, y1, 'window-glow', alpha),
    box(midX - 0.004, y0, midX + 0.004, y1, 'photo-roof'),
    box(x0, midY - 0.005, x1, midY + 0.005, 'photo-roof'),
  ];
}

const STARS: readonly Point[] = [
  [0.08, 0.1],
  [0.2, 0.24],
  [0.31, 0.07],
  [0.43, 0.18],
  [0.12, 0.36],
  [0.38, 0.33],
  [0.53, 0.06],
  [0.88, 0.08],
  [0.94, 0.27],
  [0.9, 0.42],
];

const MOON_OVER_ROOFS: readonly Shape[] = [
  fill('photo-sky'),
  lowerBand(0.45, 'sky-3', 0.35),
  lowerBand(0.6, 'sky-5', 0.25),
  ...STARS.map(([x, y], index) =>
    index % 3 === 0 ? disc(x, y, 0.009, 'star', 0.95) : disc(x, y, 0.006, 'star', 0.7),
  ),
  // The moon with two halo rings and its craters.
  oval(0.66, 0.26, 0.16, 0.21, 'moon-halo', 0.14),
  oval(0.66, 0.26, 0.125, 0.165, 'moon-halo', 0.2),
  disc(0.66, 0.26, 0.13, 'moon'),
  disc(0.63, 0.22, 0.026, 'moon-shade'),
  disc(0.69, 0.31, 0.034, 'moon-shade'),
  disc(0.705, 0.2, 0.016, 'moon-shade'),
  disc(0.62, 0.32, 0.012, 'moon-shade'),
  // The far row of roofs, showing in the gaps between the near ones.
  poly(
    [
      [0, 1],
      [0, 0.58],
      [0.12, 0.56],
      [0.17, 0.5],
      [0.28, 0.5],
      [0.28, 0.53],
      [0.44, 0.53],
      [0.52, 0.47],
      [0.6, 0.52],
      [0.66, 0.5],
      [0.75, 0.5],
      [0.8, 0.55],
      [0.92, 0.55],
      [1, 0.52],
      [1, 1],
    ],
    'sky-1',
  ),
  // Four crooked near houses, left to right, each in front of the one before.
  ...house(
    [
      [0, 1],
      [0, 0.64],
      [0.1, 0.5],
      [0.23, 0.62],
      [0.23, 1],
    ],
    [
      [0, 0.64],
      [0.1, 0.5],
      [0.23, 0.62],
    ],
    [
      [0.03, 0.6],
      [0.06, 0.6],
      [0.06, 0.52],
      [0.03, 0.525],
    ],
    [
      [0.024, 0.53],
      [0.066, 0.522],
      [0.066, 0.508],
      [0.024, 0.516],
    ],
  ),
  ...house(
    [
      [0.21, 1],
      [0.21, 0.6],
      [0.36, 0.44],
      [0.5, 0.58],
      [0.5, 1],
    ],
    [
      [0.21, 0.6],
      [0.36, 0.44],
      [0.5, 0.58],
    ],
    [
      [0.415, 0.53],
      [0.455, 0.53],
      [0.46, 0.4],
      [0.42, 0.41],
    ],
    [
      [0.41, 0.415],
      [0.47, 0.4],
      [0.47, 0.385],
      [0.41, 0.4],
    ],
  ),
  ...house(
    [
      [0.48, 1],
      [0.48, 0.68],
      [0.6, 0.57],
      [0.72, 0.66],
      [0.72, 1],
    ],
    [
      [0.48, 0.68],
      [0.6, 0.57],
      [0.72, 0.66],
    ],
    null,
    null,
  ),
  ...house(
    [
      [0.7, 1],
      [0.7, 0.58],
      [0.86, 0.47],
      [1, 0.6],
      [1, 1],
    ],
    [
      [0.7, 0.58],
      [0.86, 0.47],
      [0.985, 0.586],
    ],
    [
      [0.75, 0.56],
      [0.785, 0.56],
      [0.785, 0.45],
      [0.75, 0.455],
    ],
    [
      [0.745, 0.462],
      [0.79, 0.456],
      [0.79, 0.442],
      [0.745, 0.448],
    ],
  ),
  // One bright window, one dimmer, an attic light and a lamp far down the street.
  ...litWindow(0.3, 0.65, 0.4, 0.77, 1),
  ...litWindow(0.56, 0.73, 0.62, 0.8, 0.6),
  box(0.835, 0.55, 0.87, 0.6, 'window-glow', 0.85),
  box(0.07, 0.72, 0.12, 0.78, 'window-glow', 0.35),
];

// ---- Loaf ----

/** One score mark across the loaf: a dark cut edge with the pale crumb showing inside. */
function score(xc: number): Shape[] {
  const bottom: Point = [xc - 0.06, 0.66];
  const top: Point = [xc + 0.05, 0.45];
  return [
    poly([bottom, [xc + 0.022, 0.569], top, [xc - 0.032, 0.541]], 'tv-wood-light'),
    poly([bottom, [xc + 0.013, 0.564], top, [xc - 0.023, 0.546]], 'photo-crumb'),
  ];
}

const GINGHAM = [0.07, 0.27, 0.47, 0.67, 0.87];

const LOAF: readonly Shape[] = [
  // A blue gingham table cloth: pale bands both ways, darker where they cross.
  fill('photo-cloth'),
  ...GINGHAM.map((x) =>
    poly(
      [
        [x, 0],
        [x + 0.07, 0],
        [x + 0.07, 1],
        [x, 1],
      ],
      'photo-string',
      0.12,
    ),
  ),
  ...GINGHAM.map((y) =>
    poly(
      [
        [0, y],
        [1, y],
        [1, y + 0.07],
        [0, y + 0.07],
      ],
      'photo-string',
      0.12,
    ),
  ),
  // A folded napkin in the top corner.
  poly(
    [
      [0.78, 0],
      [1, 0],
      [1, 0.24],
    ],
    'photo-string',
    0.95,
  ),
  poly(
    [
      [0.78, 0],
      [1, 0.24],
      [0.86, 0.13],
    ],
    'photo-plate',
  ),
  // The plate, its shadow and its shallow well.
  oval(0.52, 0.62, 0.4, 0.34, 'photo-roof', 0.25),
  oval(0.5, 0.58, 0.4, 0.35, 'photo-plate'),
  oval(0.5, 0.58, 0.31, 0.27, 'cloud-light', 0.35),
  // The loaf: shadow, dark underside, crust, a warm highlight.
  oval(0.53, 0.68, 0.31, 0.14, 'photo-roof', 0.2),
  oval(0.5, 0.59, 0.3, 0.2, 'tv-wood-light'),
  oval(0.5, 0.555, 0.29, 0.2, 'photo-crust'),
  oval(0.44, 0.48, 0.17, 0.09, 'pumpkin', 0.35),
  ...score(0.38),
  ...score(0.5),
  ...score(0.62),
  // Pumpkin seeds on the crust and a few crumbs on the plate.
  ...(
    [
      [0.3, 0.5],
      [0.47, 0.39],
      [0.6, 0.4],
      [0.7, 0.53],
      [0.52, 0.69],
      [0.36, 0.64],
      [0.64, 0.66],
      [0.27, 0.6],
    ] as const
  ).map(([x, y]) => oval(x, y, 0.013, 0.012, 'photo-seed')),
  ...(
    [
      [0.2, 0.76],
      [0.25, 0.8],
      [0.78, 0.78],
      [0.76, 0.34],
    ] as const
  ).map(([x, y]) => disc(x, y, 0.01, 'photo-crust', 0.8)),
];

// ---- Kites ----

/** A puffy cloud of three overlapping ovals, `s` times the standard size. */
function cloud(cx: number, cy: number, s: number): Shape[] {
  return [
    oval(cx - 0.05 * s, cy + 0.02 * s, 0.05 * s, 0.035 * s, 'photo-string', 0.9),
    oval(cx + 0.055 * s, cy + 0.02 * s, 0.055 * s, 0.035 * s, 'photo-string', 0.9),
    oval(cx, cy, 0.07 * s, 0.05 * s, 'photo-string', 0.95),
  ];
}

/** A bow on a kite tail: a small bow tie. */
function bow(x: number, y: number, size: number, colour: ShapeColour): Shape {
  return poly(
    [
      [x - 0.018 * size, y - 0.014 * size],
      [x + 0.018 * size, y + 0.014 * size],
      [x + 0.018 * size, y - 0.014 * size],
      [x - 0.018 * size, y + 0.014 * size],
    ],
    colour,
  );
}

interface Kite {
  readonly top: Point;
  readonly right: Point;
  readonly bottom: Point;
  readonly left: Point;
  /** Where the two spars cross. The string is tied here. */
  readonly cross: Point;
  readonly colour: ShapeColour;
  readonly bowColour: ShapeColour;
  /** The tail, starting at `bottom`; a bow sits at every later point. */
  readonly tail: readonly Point[];
  readonly bowSize: number;
}

function kiteShapes(kite: Kite): Shape[] {
  return [
    strip(kite.tail, 0.004, 0, 'photo-string'),
    ...kite.tail.slice(1).map(([x, y]) => bow(x, y, kite.bowSize, kite.bowColour)),
    poly([kite.top, kite.right, kite.bottom, kite.left], kite.colour),
    poly([kite.top, kite.right, kite.cross], 'photo-string', 0.3),
    strip([kite.top, kite.bottom], 0.003, 0, 'photo-string', 0.55),
    strip([kite.left, kite.right], 0, 0.003, 'photo-string', 0.55),
  ];
}

const TEAL_KITE: Kite = {
  top: [0.26, 0.2],
  right: [0.33, 0.3],
  bottom: [0.28, 0.46],
  left: [0.2, 0.33],
  cross: [0.268, 0.314],
  colour: 'photo-kite-teal',
  bowColour: 'pumpkin',
  tail: [
    [0.28, 0.46],
    [0.255, 0.52],
    [0.285, 0.58],
    [0.26, 0.65],
  ],
  bowSize: 1,
};

const VIOLET_KITE: Kite = {
  top: [0.6, 0.05],
  right: [0.69, 0.19],
  bottom: [0.57, 0.4],
  left: [0.5, 0.17],
  cross: [0.589, 0.179],
  colour: 'photo-kite-violet',
  bowColour: 'photo-kite-teal',
  tail: [
    [0.57, 0.4],
    [0.6, 0.47],
    [0.565, 0.54],
    [0.6, 0.61],
  ],
  bowSize: 1.2,
};

const PUMPKIN_KITE: Kite = {
  top: [0.76, 0.22],
  right: [0.805, 0.28],
  bottom: [0.77, 0.36],
  left: [0.73, 0.275],
  cross: [0.764, 0.278],
  colour: 'pumpkin',
  bowColour: 'photo-kite-violet',
  tail: [
    [0.77, 0.36],
    [0.785, 0.4],
    [0.77, 0.44],
  ],
  bowSize: 0.7,
};

/** Where all three strings are staked into the grass. */
const STAKE: Point = [0.46, 0.9];

const KITES: readonly Shape[] = [
  fill('photo-day-sky'),
  lowerBand(0.5, 'photo-string', 0.15),
  ...cloud(0.13, 0.1, 1),
  ...cloud(0.38, 0.13, 0.9),
  ...cloud(0.86, 0.12, 1.1),
  // A far green hill, then the near common.
  poly(
    [
      [0, 0.82],
      [0, 0.7],
      [0.15, 0.66],
      [0.3, 0.64],
      [0.45, 0.66],
      [0.6, 0.7],
      [0.8, 0.65],
      [1, 0.62],
      [1, 0.82],
    ],
    'hill-line',
  ),
  poly(
    [
      [0, 1],
      [0, 0.78],
      [0.12, 0.75],
      [0.25, 0.73],
      [0.38, 0.74],
      [0.5, 0.76],
      [0.62, 0.74],
      [0.75, 0.71],
      [0.88, 0.71],
      [1, 0.74],
      [1, 1],
    ],
    'photo-grass',
  ),
  // A tree, with one unlucky kite caught in it.
  poly(
    [
      [0.86, 0.79],
      [0.885, 0.79],
      [0.88, 0.6],
      [0.865, 0.6],
    ],
    'tv-wood',
  ),
  oval(0.83, 0.58, 0.05, 0.07, 'photo-tree'),
  oval(0.915, 0.585, 0.05, 0.07, 'photo-tree'),
  oval(0.87, 0.52, 0.075, 0.1, 'photo-tree'),
  oval(0.85, 0.49, 0.035, 0.045, 'photo-grass', 0.5),
  strip(
    [
      [0.9, 0.55],
      [0.91, 0.6],
      [0.9, 0.64],
    ],
    0.004,
    0,
    'photo-string',
  ),
  poly(
    [
      [0.9, 0.46],
      [0.925, 0.5],
      [0.9, 0.55],
      [0.88, 0.5],
    ],
    'photo-kite-violet',
  ),
  // Little flowers in the grass.
  ...(
    [
      [0.1, 0.86],
      [0.2, 0.92],
      [0.3, 0.83],
      [0.62, 0.88],
      [0.72, 0.94],
      [0.8, 0.84],
      [0.92, 0.9],
    ] as const
  ).map(([x, y], index) => disc(x, y, 0.01, index % 2 === 0 ? 'photo-string' : 'pumpkin')),
  // The strings, from each kite down to the stake, then the stake.
  strip([TEAL_KITE.cross, [0.33, 0.6], STAKE], 0.005, 0, 'photo-string', 0.85),
  strip([VIOLET_KITE.cross, [0.53, 0.55], STAKE], 0.005, 0, 'photo-string', 0.85),
  strip([PUMPKIN_KITE.cross, [0.6, 0.6], STAKE], 0.005, 0, 'photo-string', 0.85),
  poly(
    [
      [0.452, 0.88],
      [0.47, 0.88],
      [0.466, 0.94],
      [0.456, 0.94],
    ],
    'tv-wood',
  ),
  ...kiteShapes(PUMPKIN_KITE),
  ...kiteShapes(TEAL_KITE),
  ...kiteShapes(VIOLET_KITE),
];

// ---- Cat on a sill ----

/** Mirrors a point across the picture's vertical centre line. */
function mirror([x, y]: Point): Point {
  return [1 - x, y];
}

const LEFT_CURTAIN: readonly Point[] = [
  [0.12, 0.04],
  [0.3, 0.04],
  [0.28, 0.22],
  [0.24, 0.4],
  [0.215, 0.55],
  [0.21, 0.7],
  [0.12, 0.7],
];
const LEFT_FOLD_OUTER: readonly Point[] = [
  [0.17, 0.05],
  [0.165, 0.69],
];
const LEFT_FOLD_INNER: readonly Point[] = [
  [0.235, 0.05],
  [0.2, 0.45],
  [0.19, 0.69],
];

const CAT_ON_SILL: readonly Shape[] = [
  // The wall, with faint wallpaper stripes.
  fill('photo-wall'),
  ...[0.04, 0.16, 0.28, 0.4, 0.52, 0.64, 0.76, 0.88].map((x) =>
    box(x, 0, x + 0.04, 0.98, 'photo-pane', 0.06),
  ),
  // The window: frame, a night sky deepening to violet, stars and a big moon.
  box(0.22, 0.06, 0.78, 0.7, 'photo-sill'),
  box(0.25, 0.09, 0.75, 0.68, 'photo-sky'),
  box(0.25, 0.4, 0.75, 0.68, 'sky-4', 0.6),
  box(0.25, 0.55, 0.75, 0.68, 'sky-5', 0.6),
  ...(
    [
      [0.3, 0.14],
      [0.42, 0.18],
      [0.68, 0.13],
      [0.72, 0.3],
      [0.29, 0.33],
      [0.63, 0.22],
    ] as const
  ).map(([x, y]) => disc(x, y, 0.006, 'star', 0.85)),
  oval(0.5, 0.36, 0.15, 0.2, 'moon-halo', 0.18),
  disc(0.5, 0.36, 0.15, 'moon'),
  disc(0.45, 0.28, 0.022, 'moon-shade'),
  disc(0.57, 0.27, 0.016, 'moon-shade'),
  // Reflections on the glass, then the glazing bars.
  poly(
    [
      [0.26, 0.3],
      [0.36, 0.1],
      [0.41, 0.1],
      [0.31, 0.3],
    ],
    'photo-pane',
    0.18,
  ),
  poly(
    [
      [0.62, 0.66],
      [0.7, 0.42],
      [0.73, 0.42],
      [0.65, 0.66],
    ],
    'photo-pane',
    0.18,
  ),
  box(0.49, 0.09, 0.51, 0.68, 'photo-sill'),
  box(0.25, 0.375, 0.75, 0.395, 'photo-sill'),
  // The curtain rod and two tied-back curtains with folds.
  box(0.08, 0.025, 0.92, 0.04, 'brass'),
  disc(0.08, 0.0325, 0.02, 'brass-light'),
  disc(0.92, 0.0325, 0.02, 'brass-light'),
  poly(LEFT_CURTAIN, 'photo-curtain'),
  strip(LEFT_FOLD_OUTER, 0.012, 0, 'photo-cat', 0.25),
  strip(LEFT_FOLD_INNER, 0.01, 0, 'photo-cat', 0.25),
  box(0.12, 0.455, 0.228, 0.475, 'brass'),
  poly(LEFT_CURTAIN.map(mirror), 'photo-curtain'),
  strip(LEFT_FOLD_OUTER.map(mirror), -0.012, 0, 'photo-cat', 0.25),
  strip(LEFT_FOLD_INNER.map(mirror), -0.01, 0, 'photo-cat', 0.25),
  box(0.772, 0.455, 0.88, 0.475, 'brass'),
  // The sill: top, front edge and the shadow under it.
  box(0.1, 0.7, 0.9, 0.76, 'photo-sill'),
  box(0.1, 0.76, 0.9, 0.785, 'tv-wood-light'),
  box(0.12, 0.785, 0.88, 0.82, 'photo-cat', 0.3),
  // A small pumpkin on the sill.
  oval(0.3, 0.665, 0.05, 0.045, 'pumpkin'),
  oval(0.272, 0.665, 0.012, 0.04, 'photo-crust', 0.35),
  oval(0.328, 0.665, 0.012, 0.04, 'photo-crust', 0.35),
  oval(0.3, 0.665, 0.017, 0.043, 'photo-crust', 0.5),
  box(0.295, 0.605, 0.307, 0.625, 'photo-seed'),
  // The cat, sitting with its back to the moon: body, head, ears, tail and paws.
  oval(0.5, 0.6, 0.11, 0.12, 'photo-cat'),
  oval(0.5, 0.67, 0.13, 0.06, 'photo-cat'),
  oval(0.5, 0.41, 0.075, 0.085, 'photo-cat'),
  poly(
    [
      [0.432, 0.37],
      [0.445, 0.285],
      [0.485, 0.34],
    ],
    'photo-cat',
  ),
  poly(
    [
      [0.515, 0.34],
      [0.555, 0.285],
      [0.568, 0.37],
    ],
    'photo-cat',
  ),
  poly(
    [
      [0.445, 0.355],
      [0.452, 0.305],
      [0.475, 0.338],
    ],
    'photo-curtain',
    0.6,
  ),
  poly(
    [
      [0.525, 0.338],
      [0.548, 0.305],
      [0.555, 0.355],
    ],
    'photo-curtain',
    0.6,
  ),
  poly(
    [
      [0.6, 0.715],
      [0.68, 0.72],
      [0.73, 0.7],
      [0.75, 0.66],
      [0.74, 0.62],
      [0.725, 0.625],
      [0.732, 0.66],
      [0.717, 0.69],
      [0.675, 0.705],
      [0.6, 0.7],
    ],
    'photo-cat',
  ),
  oval(0.465, 0.715, 0.03, 0.016, 'photo-cat'),
  oval(0.535, 0.715, 0.03, 0.016, 'photo-cat'),
  // The face: eyes with slit pupils, a nose and whiskers.
  oval(0.47, 0.405, 0.016, 0.019, 'photo-cat-eye'),
  oval(0.53, 0.405, 0.016, 0.019, 'photo-cat-eye'),
  oval(0.47, 0.405, 0.004, 0.015, 'photo-cat'),
  oval(0.53, 0.405, 0.004, 0.015, 'photo-cat'),
  poly(
    [
      [0.49, 0.44],
      [0.51, 0.44],
      [0.5, 0.452],
    ],
    'photo-curtain',
  ),
  strip(
    [
      [0.46, 0.452],
      [0.38, 0.44],
    ],
    0,
    0.004,
    'photo-sill',
    0.55,
  ),
  strip(
    [
      [0.46, 0.46],
      [0.385, 0.468],
    ],
    0,
    0.004,
    'photo-sill',
    0.55,
  ),
  strip(
    [
      [0.54, 0.452],
      [0.62, 0.44],
    ],
    0,
    0.004,
    'photo-sill',
    0.55,
  ),
  strip(
    [
      [0.54, 0.46],
      [0.615, 0.468],
    ],
    0,
    0.004,
    'photo-sill',
    0.55,
  ),
];

const PHOTOS: Readonly<Record<PhotoKind, readonly Shape[]>> = Object.freeze({
  'moon-over-roofs': Object.freeze(MOON_OVER_ROOFS),
  loaf: Object.freeze(LOAF),
  kite: Object.freeze(KITES),
  'cat-on-sill': Object.freeze(CAT_ON_SILL),
});

/**
 * The Feed_Photo of a kind: a flat illustration of layered shapes, back to front.
 *
 * - `moon-over-roofs`: a night sky with stars, a big haloed moon, a far row of roofs and
 *   four crooked near houses with chimneys and lit windows.
 * - `loaf`: a scored, seeded crusty loaf on a plate on a gingham cloth, with a napkin.
 * - `kite`: a day sky with clouds, three kites with tails and strings staked in the
 *   grass of a common, and a tree with a fourth kite caught in it.
 * - `cat-on-sill`: a wall, a window with panes, curtains and a moon, and a cat with
 *   yellow eyes sitting on the sill beside a small pumpkin.
 *
 * Invariants: pure, total over PhotoKind and deterministic (the same frozen list every
 * call); the list is non-empty and starts with a rect filling the unit box; every shape
 * lies inside the unit box; every colour is a Page_Palette name; every alpha is from 0
 * to 1.
 */
export function photoShapes(kind: PhotoKind): readonly Shape[] {
  return PHOTOS[kind];
}
