// Icon_Script: draws the extension icon (four reception bars of rising height on a
// transparent background) and writes it as RGBA PNGs. It uses only Node built-ins and
// fixed deflate options, so every run writes byte-identical files.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

/** The square sizes written by `writeIcons`, in pixels. */
export const ICON_SIZES = [16, 32, 48, 128];

/** Bar colour: a flat LCD green of our own choosing, fully opaque. */
const BAR_RGBA = [74, 186, 120, 255];

const BAR_COUNT = 4;

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const DEFAULT_DIR = fileURLToPath(new URL('../public/icons/', import.meta.url));

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function uint32(value) {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function chunk(type, data) {
  const typeBytes = Array.from(type, (ch) => ch.charCodeAt(0));
  const body = new Uint8Array(4 + data.length);
  body.set(typeBytes, 0);
  body.set(data, 4);
  const out = new Uint8Array(12 + data.length);
  out.set(uint32(data.length), 0);
  out.set(body, 4);
  out.set(uint32(crc32(body)), 8 + data.length);
  return out;
}

/**
 * Draws the icon at `size` x `size` as raw RGBA pixels, row by row. Every bar edge
 * falls on a whole pixel and there is no anti-aliasing, so the bars stay crisp at 16 px.
 */
export function drawIcon(size) {
  if (!Number.isInteger(size) || size < 8) {
    throw new RangeError(`Icon size must be an integer of at least 8, got ${size}`);
  }
  const pixels = new Uint8Array(size * size * 4);
  const pad = Math.max(1, Math.floor(size / 16));
  const gap = pad;
  const barWidth = Math.floor((size - 2 * pad - (BAR_COUNT - 1) * gap) / BAR_COUNT);
  const totalWidth = BAR_COUNT * barWidth + (BAR_COUNT - 1) * gap;
  const left = Math.floor((size - totalWidth) / 2);
  const bottom = size - pad;
  const maxHeight = size - 2 * pad;

  for (let i = 0; i < BAR_COUNT; i += 1) {
    const x0 = left + i * (barWidth + gap);
    const height = Math.round((maxHeight * (i + 1)) / BAR_COUNT);
    for (let y = bottom - height; y < bottom; y += 1) {
      for (let x = x0; x < x0 + barWidth; x += 1) {
        pixels.set(BAR_RGBA, (y * size + x) * 4);
      }
    }
  }
  return pixels;
}

/** Encodes the icon at `size` as a PNG: colour type 6 (RGBA), bit depth 8, no filtering. */
export function renderIconPng(size) {
  const pixels = drawIcon(size);
  const stride = size * 4;
  const raw = new Uint8Array(size * (stride + 1));
  for (let y = 0; y < size; y += 1) {
    // Filter byte 0 (None), then the scanline.
    raw[y * (stride + 1)] = 0;
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }

  const ihdr = new Uint8Array(13);
  ihdr.set(uint32(size), 0);
  ihdr.set(uint32(size), 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: truecolour with alpha
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // no interlace

  const idat = new Uint8Array(deflateSync(raw, { level: 9, memLevel: 9, strategy: 0 }));

  const parts = [
    Uint8Array.from(PNG_SIGNATURE),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    png.set(part, offset);
    offset += part.length;
  }
  return png;
}

/**
 * Writes icon-16.png, icon-32.png, icon-48.png and icon-128.png into `dir`
 * (default public/icons/), creating it if needed. Returns the paths written.
 */
export function writeIcons(dir = DEFAULT_DIR) {
  mkdirSync(dir, { recursive: true });
  return ICON_SIZES.map((size) => {
    const path = join(dir, `icon-${size}.png`);
    writeFileSync(path, renderIconPng(size));
    return path;
  });
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  for (const path of writeIcons()) {
    console.log(`wrote ${path}`);
  }
}
