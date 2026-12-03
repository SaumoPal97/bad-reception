import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { ICON_SIZES, writeIcons } from '../../scripts/icons.mjs';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const NAMES = ['icon-16.png', 'icon-32.png', 'icon-48.png', 'icon-128.png'];

// Independent CRC-32 (IEEE, as used by PNG) so the test does not trust the script's own.
function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface Chunk {
  type: string;
  data: Buffer;
  crc: number;
  computedCrc: number;
}

function readChunks(png: Buffer): Chunk[] {
  const chunks: Chunk[] = [];
  let offset = SIGNATURE.length;
  while (offset < png.length) {
    const length = png.readUInt32BE(offset);
    const typeAndData = png.subarray(offset + 4, offset + 8 + length);
    chunks.push({
      type: typeAndData.subarray(0, 4).toString('latin1'),
      data: typeAndData.subarray(4),
      crc: png.readUInt32BE(offset + 8 + length),
      computedCrc: crc32(typeAndData),
    });
    offset += 12 + length;
  }
  return chunks;
}

const tempDirs: string[] = [];

function freshDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'bad-reception-icons-'));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('icon script', () => {
  it('writes the four icon files', () => {
    const dir = freshDir();
    const written = writeIcons(dir);
    expect(written).toEqual(NAMES.map((name) => join(dir, name)));
    expect([...ICON_SIZES]).toEqual([16, 32, 48, 128]);
  });

  it('writes RGBA PNGs of the exact size with transparent corners and opaque bars', () => {
    const dir = freshDir();
    writeIcons(dir);

    for (const size of [16, 32, 48, 128]) {
      const png = readFileSync(join(dir, `icon-${size}.png`));
      expect(png.subarray(0, 8).equals(SIGNATURE)).toBe(true);

      const chunks = readChunks(png);
      expect(chunks.map((c) => c.type)).toEqual(['IHDR', 'IDAT', 'IEND']);
      for (const c of chunks) {
        expect(c.crc).toBe(c.computedCrc);
      }

      const ihdr = chunks[0]!.data;
      expect(ihdr.length).toBe(13);
      expect(ihdr.readUInt32BE(0)).toBe(size);
      expect(ihdr.readUInt32BE(4)).toBe(size);
      expect(ihdr[8]).toBe(8);
      expect(ihdr[9]).toBe(6);

      const raw = inflateSync(chunks[1]!.data);
      const stride = 1 + size * 4;
      expect(raw.length).toBe(size * stride);

      const alphaAt = (x: number, y: number) => raw[y * stride + 1 + x * 4 + 3];
      let opaque = 0;
      for (let y = 0; y < size; y += 1) {
        expect(raw[y * stride]).toBe(0);
        for (let x = 0; x < size; x += 1) {
          if (alphaAt(x, y) === 255) opaque += 1;
        }
      }
      expect(alphaAt(0, 0)).toBe(0);
      expect(alphaAt(size - 1, 0)).toBe(0);
      expect(opaque).toBeGreaterThan(0);
    }
  });

  it('writes byte-identical files on every run', () => {
    const first = freshDir();
    const second = freshDir();
    writeIcons(first);
    writeIcons(second);
    for (const name of NAMES) {
      expect(readFileSync(join(first, name)).equals(readFileSync(join(second, name)))).toBe(true);
    }
  });
});
