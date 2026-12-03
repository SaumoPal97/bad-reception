// Types for scripts/icons.mjs, so the TypeScript tests can import it without allowJs.

/** The square sizes written by `writeIcons`, in pixels. */
export declare const ICON_SIZES: readonly number[];

/** Draws the icon at `size` x `size` as raw RGBA pixels, row by row. */
export declare function drawIcon(size: number): Uint8Array;

/** Encodes the icon at `size` as a PNG: colour type 6 (RGBA), bit depth 8, no filtering. */
export declare function renderIconPng(size: number): Uint8Array;

/** Writes the four icon PNGs into `dir` (default public/icons/). Returns the paths written. */
export declare function writeIcons(dir?: string): string[];
