/**
 * The Avatars: a small geometric identicon for each account handle, generated in code
 * (Requirement 11.3, 18.5). The handle's FNV-1a hash picks a pre-checked colour pair from
 * AVATAR_PAIRS, a main figure, a quarter turn, a size and an optional corner accent, so the
 * same handle always gives the same picture and different handles almost always differ.
 *
 * Units: 0..1 in each direction. The background tile fills the unit box exactly; every
 * figure keeps inside 0.14..0.86 and every corner accent inside the box.
 *
 * Pure: no DOM, Chrome, timer, clock or random source.
 */

import { AVATAR_PAIRS, type AvatarColourName } from './palette';
import type { Shape } from './shapes';

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * The FNV-1a 32-bit hash of the handle's UTF-16 code units.
 *
 * Invariants: pure, total and deterministic; the result is a whole number from 0 to
 * 2^32 − 1; the empty string gives the offset basis 0x811C9DC5.
 */
export function hashHandle(handle: string): number {
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < handle.length; index += 1) {
    hash ^= handle.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME);
  }
  return hash >>> 0;
}

type Point = readonly [number, number];

/** How a figure is placed: scaled about the centre, then turned by quarter turns. */
interface Placement {
  readonly scale: number;
  readonly quarter: number;
}

/** The sizes a main figure may take. At 1.06 every figure still ends inside 0.14..0.86. */
const SCALES: readonly number[] = [0.88, 0.94, 1, 1.06];

function place(point: Point, placement: Placement): Point {
  let x = 0.5 + (point[0] - 0.5) * placement.scale;
  let y = 0.5 + (point[1] - 0.5) * placement.scale;
  for (let turn = 0; turn < placement.quarter; turn += 1) {
    const turnedX = 1 - y;
    y = x;
    x = turnedX;
  }
  return [x, y];
}

function polygon(points: readonly Point[], colour: AvatarColourName, at: Placement): Shape {
  return { kind: 'polygon', points: points.map((point) => place(point, at)), colour, alpha: 1 };
}

function disc(
  cx: number,
  cy: number,
  r: number,
  colour: AvatarColourName,
  at: Placement,
): Shape {
  const [x, y] = place([cx, cy], at);
  const radius = r * at.scale;
  return { kind: 'ellipse', cx: x, cy: y, rx: radius, ry: radius, colour, alpha: 1 };
}

/** Points on a circle from one fraction of a turn to another, both ends included. */
function arc(
  cx: number,
  cy: number,
  r: number,
  from: number,
  to: number,
  steps: number,
): Point[] {
  const points: Point[] = [];
  for (let step = 0; step <= steps; step += 1) {
    const angle = 2 * Math.PI * (from + ((to - from) * step) / steps);
    points.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
  }
  return points;
}

/** A main figure in the main colour, sometimes with parts in the accent colour. */
type Figure = (main: AvatarColourName, accent: AvatarColourName, at: Placement) => Shape[];

/**
 * The main figures, each drawn inside 0.16..0.84 before scaling. The ring is one polygon
 * with a hole (outer circle one way, inner circle back), so nothing is ever painted in
 * the background colour on top of a figure.
 */
const FIGURES: readonly Figure[] = [
  // Circle.
  (main, _accent, at) => [disc(0.5, 0.5, 0.3, main, at)],
  // Ring with a centre dot (a target).
  (main, accent, at) => [
    polygon([...arc(0.5, 0.5, 0.31, 0, 1, 40), ...arc(0.5, 0.5, 0.17, 1, 0, 40)], main, at),
    disc(0.5, 0.5, 0.08, accent, at),
  ],
  // Diamond.
  (main, _accent, at) => [
    polygon(
      [
        [0.5, 0.17],
        [0.83, 0.5],
        [0.5, 0.83],
        [0.17, 0.5],
      ],
      main,
      at,
    ),
  ],
  // Triangle.
  (main, _accent, at) => [
    polygon(
      [
        [0.5, 0.21],
        [0.83, 0.77],
        [0.17, 0.77],
      ],
      main,
      at,
    ),
  ],
  // Three slanted stripes.
  (main, _accent, at) =>
    [0, 1, 2].map((index) => {
      const x = 0.19 + 0.18 * index;
      return polygon(
        [
          [x, 0.78],
          [x + 0.1, 0.78],
          [x + 0.26, 0.22],
          [x + 0.16, 0.22],
        ],
        main,
        at,
      );
    }),
  // Half-moon: the top half of a disc, centred in the tile.
  (main, _accent, at) => [polygon(arc(0.5, 0.66, 0.32, 0.5, 1, 24), main, at)],
  // Quartered square: two diagonal quarters.
  (main, _accent, at) => [
    polygon(
      [
        [0.2, 0.2],
        [0.5, 0.2],
        [0.5, 0.5],
        [0.2, 0.5],
      ],
      main,
      at,
    ),
    polygon(
      [
        [0.5, 0.5],
        [0.8, 0.5],
        [0.8, 0.8],
        [0.5, 0.8],
      ],
      main,
      at,
    ),
  ],
  // Plus.
  (main, _accent, at) => [
    polygon(
      [
        [0.4, 0.2],
        [0.6, 0.2],
        [0.6, 0.4],
        [0.8, 0.4],
        [0.8, 0.6],
        [0.6, 0.6],
        [0.6, 0.8],
        [0.4, 0.8],
        [0.4, 0.6],
        [0.2, 0.6],
        [0.2, 0.4],
        [0.4, 0.4],
      ],
      main,
      at,
    ),
  ],
  // Four dots, the diagonals in the two colours.
  (main, accent, at) => [
    disc(0.32, 0.32, 0.11, main, at),
    disc(0.68, 0.68, 0.11, main, at),
    disc(0.68, 0.32, 0.11, accent, at),
    disc(0.32, 0.68, 0.11, accent, at),
  ],
  // Hourglass: two triangles tip to tip.
  (main, _accent, at) => [
    polygon(
      [
        [0.22, 0.2],
        [0.78, 0.2],
        [0.5, 0.5],
      ],
      main,
      at,
    ),
    polygon(
      [
        [0.5, 0.5],
        [0.78, 0.8],
        [0.22, 0.8],
      ],
      main,
      at,
    ),
  ],
];

/** A corner accent in the accent colour, clear of every main figure at every size. */
type Accent = (accent: AvatarColourName, at: Placement) => Shape[];

/** The corner accents. The first two entries are "no accent", so most tiles stay simple. */
const ACCENTS: readonly Accent[] = [
  () => [],
  () => [],
  // Two dots in opposite corners.
  (accent, at) => [disc(0.12, 0.12, 0.05, accent, at), disc(0.88, 0.88, 0.05, accent, at)],
  // A dot in every corner.
  (accent, at) => [
    disc(0.12, 0.12, 0.045, accent, at),
    disc(0.88, 0.12, 0.045, accent, at),
    disc(0.88, 0.88, 0.045, accent, at),
    disc(0.12, 0.88, 0.045, accent, at),
  ],
  // Two corner wedges.
  (accent, at) => [
    polygon(
      [
        [0, 0],
        [0.2, 0],
        [0, 0.2],
      ],
      accent,
      at,
    ),
    polygon(
      [
        [1, 1],
        [0.8, 1],
        [1, 0.8],
      ],
      accent,
      at,
    ),
  ],
  // A bar along one edge.
  (accent, at) => [
    polygon(
      [
        [0.24, 0.89],
        [0.76, 0.89],
        [0.76, 0.94],
        [0.24, 0.94],
      ],
      accent,
      at,
    ),
  ],
];

/**
 * The Avatar for an account handle: a background tile filling the unit box, then one
 * main figure and sometimes a corner accent, chosen from the handle's hash.
 *
 * Invariants: pure, total and deterministic, so the same handle (or a copy of it) always
 * gives a deep-equal list (Requirement 11.3); the first shape is the background tile, the
 * rect (0, 0, 1, 1); every shape lies inside the unit box; every colour is an Avatar colour
 * of the Page_Palette; every shape after the first is in a figure colour that AVATAR_PAIRS
 * pairs with the background, so it differs from the background with a contrast ratio of
 * at least 3:1.
 */
export function avatarShapes(handle: string): readonly Shape[] {
  let rest = hashHandle(handle);
  const take = (count: number): number => {
    const value = rest % count;
    rest = Math.floor(rest / count);
    return value;
  };

  // Each index is below its list's length, so the lookups below always find an entry.
  const pair = AVATAR_PAIRS[take(AVATAR_PAIRS.length)];
  const figure = FIGURES[take(FIGURES.length)];
  const quarter = take(4);
  const scale = SCALES[take(SCALES.length)] ?? 1;
  const accentShapes = ACCENTS[take(ACCENTS.length)];
  if (pair === undefined || figure === undefined || accentShapes === undefined) {
    return [];
  }
  const [background, main] = pair;
  const partners = AVATAR_PAIRS.filter(([tile]) => tile === background).map(([, ink]) => ink);
  const accent = partners[take(partners.length)] ?? main;

  return [
    { kind: 'rect', x: 0, y: 0, w: 1, h: 1, colour: background, alpha: 1 },
    ...figure(main, accent, { scale, quarter }),
    ...accentShapes(accent, { scale: 1, quarter }),
  ];
}
