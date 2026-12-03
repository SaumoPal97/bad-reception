/**
 * The shape types shared by the Scene_Model, the Avatars and the Feed_Photos. A shape is
 * plain data: a geometry in the drawing's own units, a Page_Palette colour name and an
 * opacity. Only `painter.ts` turns shapes into pixels.
 *
 * Units: 0..1 in each direction for Avatars and Feed_Photos; pixels of BROADCAST_SIZE for
 * the Broadcast.
 *
 * Types only: no values, no DOM, Chrome, timer, clock or random source.
 */

import type { PAGE_PALETTE } from './palette';

/**
 * The name of one Page_Palette colour. Every shape is filled with one of these, so a
 * shape can never carry a colour that is not in the Page_Palette (Requirement 18.3).
 */
export type ShapeColour = keyof typeof PAGE_PALETTE;

/**
 * One flat shape to paint, back to front in list order.
 *
 * - `rect`: the box from (`x`, `y`) with width `w` and height `h`.
 * - `ellipse`: centre (`cx`, `cy`) and radii `rx`, `ry`.
 * - `polygon`: the closed path through `points`, each `[x, y]`.
 * - `text`: Bitmap_Font lettering with its top-left lit pixel cell at (`x`, `y`), each
 *   font pixel a `scale` × `scale` square.
 *
 * `alpha` is the opacity from 0 to 1.
 */
export type Shape =
  | {
      readonly kind: 'rect';
      readonly x: number;
      readonly y: number;
      readonly w: number;
      readonly h: number;
      readonly colour: ShapeColour;
      readonly alpha: number;
    }
  | {
      readonly kind: 'ellipse';
      readonly cx: number;
      readonly cy: number;
      readonly rx: number;
      readonly ry: number;
      readonly colour: ShapeColour;
      readonly alpha: number;
    }
  | {
      readonly kind: 'polygon';
      readonly points: readonly (readonly [number, number])[];
      readonly colour: ShapeColour;
      readonly alpha: number;
    }
  | {
      readonly kind: 'text';
      readonly x: number;
      readonly y: number;
      readonly scale: number;
      readonly text: string;
      readonly colour: ShapeColour;
      readonly alpha: number;
    };
