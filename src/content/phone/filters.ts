/**
 * The phone mode SVG filters: `br-pixelate` (hard-edged low-resolution blocks) and
 * `br-lcd` (a flat four-tone green-grey LCD). The Phone_Renderer's pixel and LCD layers
 * reference them with `backdrop-filter: url(#br-pixelate)` and `url(#br-lcd)`.
 *
 * Importing this module touches no global: the DOM is reached only through the `Document`
 * passed to `createPhoneFilters`, and `CSS` only inside `pixelFilterUsable`, so the pure
 * helpers run in plain Node tests. Nodes are made only with `createElementNS` and
 * `setAttribute`, never from markup, so YouTube's Trusted Types never fire.
 */

import type { Rgb } from '../shared/colour';
import { createSvgEl } from '../shared/dom';
import { LCD_PALETTE } from '../shared/palette';

/** The id of the pixelate filter, for `url(#br-pixelate)`. */
export const PIXELATE_FILTER_ID = 'br-pixelate';

/** The id of the LCD palette filter, for `url(#br-lcd)`. */
export const LCD_FILTER_ID = 'br-lcd';

/**
 * Whether the Chrome 120 browser check (task 17.4) has confirmed that `backdrop-filter`
 * renders these SVG filters from a shadow root. Until it has, phone mode always uses the
 * Pixel_Fallback.
 */
export const PIXEL_FILTER_ENABLED = false;

/** The smallest and largest block size `blockSizePx` returns for a pixelation above 0. */
const MIN_BLOCK_PX = 2;
const MAX_BLOCK_PX = 12;

/** Rec. 709 luma weights, applied to the sRGB-encoded channels. */
const LUMA_R = 0.2126;
const LUMA_G = 0.7152;
const LUMA_B = 0.0722;

/**
 * Whether the Phone_Renderer may use the SVG pixel and LCD filters, or must use the
 * Pixel_Fallback instead.
 *
 * Invariants:
 * - never throws, and is false wherever the `CSS` global is missing (for example in Node)
 *   or `CSS.supports` throws;
 * - with no `override` (the default), true exactly when PIXEL_FILTER_ENABLED is true and
 *   `CSS.supports('backdrop-filter', 'url(#br-pixelate)')` is true;
 * - `override === true` ignores PIXEL_FILTER_ENABLED and is exactly the `CSS.supports`
 *   check, so the browser-check fixture can force the filters on for screenshots without
 *   editing code;
 * - `override === false` is always false, forcing the Pixel_Fallback;
 * - reads no storage, clock or random source and keeps no state.
 */
export function pixelFilterUsable(override?: boolean): boolean {
  if (override === false) return false;
  if (override === undefined && !PIXEL_FILTER_ENABLED) return false;
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false;
  try {
    return CSS.supports('backdrop-filter', `url(#${PIXELATE_FILTER_ID})`);
  } catch {
    return false;
  }
}

/** The per-channel `tableValues` of the LCD `feComponentTransfer`, each 0..1. */
export interface LcdTransferTables {
  readonly r: readonly number[];
  readonly g: readonly number[];
  readonly b: readonly number[];
}

/**
 * The discrete transfer tables that map luminance onto a four-tone palette.
 *
 * Invariants:
 * - pure; keeps no state; never throws;
 * - each table has exactly four entries, in the order dark, mid, light, pale, so with
 *   `type="discrete"` luminance in [0, 0.25) becomes dark, [0.25, 0.5) mid, [0.5, 0.75)
 *   light and [0.75, 1] pale: page whites turn pale and black text turns dark;
 * - entry k of table `r` is `palette[k].r / 255` (likewise `g` and `b`), so under
 *   `color-interpolation-filters="sRGB"` each step lands exactly on a palette colour's
 *   8-bit sRGB code; every entry is in 0..1;
 * - the default palette is LCD_PALETTE.
 */
export function lcdTransferTables(
  palette: {
    readonly dark: Rgb;
    readonly mid: Rgb;
    readonly light: Rgb;
    readonly pale: Rgb;
  } = LCD_PALETTE,
): LcdTransferTables {
  const steps = [palette.dark, palette.mid, palette.light, palette.pale];
  return {
    r: steps.map((c) => c.r / 255),
    g: steps.map((c) => c.g / 255),
    b: steps.map((c) => c.b / 255),
  };
}

/**
 * The output of an SVG `type="discrete"` transfer function for one channel value.
 *
 * Invariants:
 * - pure; never throws;
 * - follows Filter Effects 1: with n entries, an input C in [k/n, (k+1)/n) gives entry k,
 *   and C = 1 gives the last entry;
 * - C is clamped to 0..1 first, NaN counts as 0;
 * - an empty table returns C unchanged (the identity, as the spec says).
 */
export function discreteTransfer(tableValues: readonly number[], c: number): number {
  const clamped = Number.isNaN(c) ? 0 : Math.min(1, Math.max(0, c));
  const n = tableValues.length;
  if (n === 0) return clamped;
  const k = Math.min(n - 1, Math.floor(clamped * n));
  return tableValues[k] ?? clamped;
}

/** The numbers that place the pixelate filter's primitives for one block size. */
export interface PixelateGeometry {
  /** Block edge in CSS px: the tile size of the sample grid. */
  readonly block: number;
  /** x and y of the 1 × 1 sample inside each tile; equal to `radius`. */
  readonly sample: number;
  /** The `feMorphology` dilate radius, so the dilated sample is 2 × radius + 1 wide. */
  readonly radius: number;
  /** 1 when the dilated sample is one pixel short of the block (even sizes), else 0. */
  readonly gap: 0 | 1;
}

/**
 * The pixelate primitives' geometry for a block size, or null when there is no filter.
 *
 * Invariants:
 * - pure; never throws for any number;
 * - null for NaN or a size below 2 (`blockSizePx` gives 0 for "no pixelation");
 * - otherwise `block` is the size rounded to a whole pixel and capped at 12, so 2..12;
 * - `radius` is ⌊(block − 1) / 2⌋ and `sample` equals it, so the dilated sample covers
 *   [0, 2 × radius] of its tile; `gap` is block − (2 × radius + 1), which is 1 for even
 *   blocks and 0 for odd ones. The filter fills that one-pixel gap by copying each block
 *   one pixel right and down, so every block is exactly `block` px with hard edges and no
 *   overlap between neighbours.
 */
export function pixelateGeometry(blockSize: number): PixelateGeometry | null {
  if (!(blockSize >= MIN_BLOCK_PX)) return null;
  const block = Math.min(MAX_BLOCK_PX, Math.round(blockSize));
  const radius = Math.floor((block - 1) / 2);
  const gap = block - (2 * radius + 1) === 1 ? 1 : 0;
  return { block, sample: radius, radius, gap };
}

/** The built filters. */
export interface PhoneFilters {
  /** The detached 0 × 0 `<svg>` holding both filters; the renderer appends it to its shadow root. */
  readonly svg: SVGSVGElement;
  /**
   * Sets the pixelate block size, normally `blockSizePx(look.pixelation)`. Attributes are
   * rewritten only when the resulting block changes; a size below 2 (no pixelation) or NaN
   * leaves the filter as it is, since the renderer hides the pixel layer then.
   */
  setBlockSize(blockSize: number): void;
  /** The block size the pixelate filter currently draws, 2..12 CSS px. */
  blockSize(): number;
}

/** The attributes every filter carries. */
const FILTER_ATTRS = {
  'color-interpolation-filters': 'sRGB',
  primitiveUnits: 'userSpaceOnUse',
  x: '0',
  y: '0',
  width: '100%',
  height: '100%',
} as const;

function lumaMatrix(): string {
  const row = `${LUMA_R} ${LUMA_G} ${LUMA_B} 0 0`;
  return [row, row, row, '0 0 0 1 0'].join(' ');
}

/**
 * Builds the `<svg>` with the `br-pixelate` and `br-lcd` filters, detached.
 *
 * Invariants:
 * - uses only `doc.createElementNS` (through createSvgEl) and `setAttribute`; never parses
 *   markup, adds no listener, and touches no node outside the returned `<svg>`;
 * - the `<svg>` is `width="0" height="0"`, `aria-hidden="true"` and `focusable="false"`,
 *   positioned absolutely, so it takes no space and draws nothing itself;
 * - both filters have `color-interpolation-filters="sRGB"`, `primitiveUnits="userSpaceOnUse"`
 *   and the region x 0, y 0, 100% × 100%;
 * - `br-pixelate` is feFlood (a 1 × 1 opaque sample) → feComposite (crop to a block × block
 *   tile) → feTile → feComposite `in` with the SourceGraphic (one backdrop pixel per block)
 *   → feMorphology `dilate` → two feOffset + feComposite `over` steps that fill the one-pixel
 *   gap of even sizes, giving flat, hard-edged blocks of `pixelateGeometry(size).block` px;
 * - `br-lcd` is a luminance feColorMatrix (0.2126, 0.7152, 0.0722 in every colour channel,
 *   alpha kept) → feComponentTransfer with `type="discrete"` feFuncR/G/B whose tableValues
 *   are `lcdTransferTables()`, so its output holds only the four LCD_PALETTE colours;
 * - `initialBlockSize` defaults to 2 and is normalised like `setBlockSize`; after building,
 *   pixelate attributes are written again only when the block size changes.
 */
export function createPhoneFilters(doc: Document, initialBlockSize = MIN_BLOCK_PX): PhoneFilters {
  const svg = createSvgEl(doc, 'svg', {
    width: '0',
    height: '0',
    'aria-hidden': 'true',
    focusable: 'false',
    style: 'position: absolute; width: 0; height: 0; overflow: hidden;',
  });
  const defs = createSvgEl(doc, 'defs');
  svg.appendChild(defs);

  // br-pixelate. Geometry attributes are filled in by applyBlock below.
  const pixelate = createSvgEl(doc, 'filter', { id: PIXELATE_FILTER_ID, ...FILTER_ATTRS });
  const flood = createSvgEl(doc, 'feFlood', {
    'flood-color': '#000',
    'flood-opacity': '1',
    width: '1',
    height: '1',
    result: 'dot',
  });
  const cell = createSvgEl(doc, 'feComposite', {
    in: 'dot',
    in2: 'dot',
    operator: 'over',
    x: '0',
    y: '0',
    result: 'cell',
  });
  const tile = createSvgEl(doc, 'feTile', { in: 'cell', result: 'grid' });
  const samples = createSvgEl(doc, 'feComposite', {
    in: 'SourceGraphic',
    in2: 'grid',
    operator: 'in',
    result: 'samples',
  });
  const dilate = createSvgEl(doc, 'feMorphology', {
    in: 'samples',
    operator: 'dilate',
    result: 'blocks',
  });
  const shiftX = createSvgEl(doc, 'feOffset', {
    in: 'blocks',
    dy: '0',
    result: 'shiftX',
  });
  const fillX = createSvgEl(doc, 'feComposite', {
    in: 'blocks',
    in2: 'shiftX',
    operator: 'over',
    result: 'fillX',
  });
  const shiftY = createSvgEl(doc, 'feOffset', { in: 'fillX', dx: '0', result: 'shiftY' });
  const fillY = createSvgEl(doc, 'feComposite', {
    in: 'fillX',
    in2: 'shiftY',
    operator: 'over',
  });
  for (const node of [flood, cell, tile, samples, dilate, shiftX, fillX, shiftY, fillY]) {
    pixelate.appendChild(node);
  }
  defs.appendChild(pixelate);

  // br-lcd.
  const lcd = createSvgEl(doc, 'filter', { id: LCD_FILTER_ID, ...FILTER_ATTRS });
  lcd.appendChild(
    createSvgEl(doc, 'feColorMatrix', { type: 'matrix', values: lumaMatrix(), result: 'luma' }),
  );
  const transfer = createSvgEl(doc, 'feComponentTransfer', { in: 'luma' });
  const tables = lcdTransferTables();
  transfer.appendChild(
    createSvgEl(doc, 'feFuncR', { type: 'discrete', tableValues: tables.r.join(' ') }),
  );
  transfer.appendChild(
    createSvgEl(doc, 'feFuncG', { type: 'discrete', tableValues: tables.g.join(' ') }),
  );
  transfer.appendChild(
    createSvgEl(doc, 'feFuncB', { type: 'discrete', tableValues: tables.b.join(' ') }),
  );
  lcd.appendChild(transfer);
  defs.appendChild(lcd);

  let current = 0;

  const applyBlock = (blockSize: number): void => {
    const geometry = pixelateGeometry(blockSize);
    if (geometry === null || geometry.block === current) return;
    current = geometry.block;
    const block = String(geometry.block);
    const sample = String(geometry.sample);
    const gap = String(geometry.gap);
    flood.setAttribute('x', sample);
    flood.setAttribute('y', sample);
    cell.setAttribute('width', block);
    cell.setAttribute('height', block);
    dilate.setAttribute('radius', String(geometry.radius));
    shiftX.setAttribute('dx', gap);
    shiftY.setAttribute('dy', gap);
  };

  applyBlock(initialBlockSize);
  if (current === 0) applyBlock(MIN_BLOCK_PX);

  return {
    svg,
    setBlockSize: applyBlock,
    blockSize: () => current,
  };
}
