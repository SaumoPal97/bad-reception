import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { zipDirectory } from '../../scripts/zip.mjs';

// Independent CRC-32 (IEEE, as used by zip) so the test does not trust the script's own.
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

interface Entry {
  name: string;
  method: number;
  crc: number;
  contents: Buffer;
}

/** Reads a zip with no archive comment through its central directory. */
function readZip(zip: Buffer): Entry[] {
  const end = zip.length - 22;
  expect(zip.readUInt32LE(end)).toBe(0x06054b50);
  const count = zip.readUInt16LE(end + 10);
  const centralSize = zip.readUInt32LE(end + 12);
  let cursor = zip.readUInt32LE(end + 16);
  expect(cursor + centralSize).toBe(end);

  const entries: Entry[] = [];
  for (let i = 0; i < count; i += 1) {
    expect(zip.readUInt32LE(cursor)).toBe(0x02014b50);
    const method = zip.readUInt16LE(cursor + 10);
    const crc = zip.readUInt32LE(cursor + 16);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const size = zip.readUInt32LE(cursor + 24);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const name = zip.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');

    expect(zip.readUInt32LE(localOffset)).toBe(0x04034b50);
    const localNameLength = zip.readUInt16LE(localOffset + 26);
    const localExtraLength = zip.readUInt16LE(localOffset + 28);
    const localNameEnd = localOffset + 30 + localNameLength;
    expect(zip.subarray(localOffset + 30, localNameEnd).toString('utf8')).toBe(name);
    expect(zip.readUInt32LE(localOffset + 14)).toBe(crc);

    const dataStart = localNameEnd + localExtraLength;
    const data = zip.subarray(dataStart, dataStart + compressedSize);
    const contents = method === 8 ? inflateRawSync(data) : Buffer.from(data);
    expect([0, 8]).toContain(method);
    expect(contents.length).toBe(size);

    entries.push({ name, method, crc, contents });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

const tempDirs: string[] = [];

function freshDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'bad-reception-zip-'));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

const FILES: Record<string, string> = {
  'manifest.json': '{"manifest_version":3,"name":"Bad Reception"}\n',
  'icons/icon-16.png': 'not really a png '.repeat(50),
  'content/tv/nested/deep.js': 'console.log("tv");\n',
  'empty.txt': '',
};

function makeSource(): string {
  const dir = freshDir();
  for (const [name, contents] of Object.entries(FILES)) {
    const full = join(dir, ...name.split('/'));
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, contents);
  }
  return dir;
}

describe('zip script', () => {
  it('puts the folder contents at the archive root with matching contents and CRCs', () => {
    const source = makeSource();
    const zipFile = join(freshDir(), 'release', 'out.zip');

    const names = zipDirectory(source, zipFile);
    const expectedNames = Object.keys(FILES).sort();
    expect(names).toEqual(expectedNames);

    const entries = readZip(readFileSync(zipFile));
    expect(entries.map((e) => e.name)).toEqual(expectedNames);
    for (const entry of entries) {
      expect(entry.name.startsWith('/')).toBe(false);
      expect(entry.name.includes('\\')).toBe(false);
      expect(entry.contents.toString('utf8')).toBe(FILES[entry.name]);
      expect(entry.crc).toBe(crc32(entry.contents));
      expect(entry.method).toBe(entry.contents.length === 0 ? 0 : 8);
    }
  });

  it('writes byte-identical archives for the same folder', () => {
    const source = makeSource();
    const out = freshDir();
    zipDirectory(source, join(out, 'a.zip'));
    zipDirectory(source, join(out, 'b.zip'));
    expect(readFileSync(join(out, 'a.zip')).equals(readFileSync(join(out, 'b.zip')))).toBe(true);
  });

  it('throws when the source folder does not exist', () => {
    const missing = join(freshDir(), 'dist');
    expect(() => zipDirectory(missing, join(freshDir(), 'out.zip'))).toThrow(/not a folder/);
  });
});
