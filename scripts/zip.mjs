// Zip_Script: packs the built extension in dist/ into release/bad-reception-<version>.zip
// with the files at the archive root (Requirement 17.5). Uses only Node built-ins: the
// archive format is written here, deflate comes from node:zlib and the CRC-32 is computed
// in the script. Entries are sorted and carry a fixed timestamp, so the same dist/ always
// gives the same bytes.

import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TextEncoder } from 'node:util';
import { deflateRawSync } from 'node:zlib';

const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_SIGNATURE = 0x06054b50;

/** Version 2.0: needed for deflate. The high byte 0 of "version made by" means MS-DOS. */
const ZIP_VERSION = 20;

/** General purpose flag bit 11: file names are UTF-8. */
const FLAG_UTF8 = 0x0800;

const METHOD_STORED = 0;
const METHOD_DEFLATE = 8;

/** 1980-01-01 00:00:00, the earliest DOS date, used for every entry so builds reproduce. */
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;

/** Limits of the classic (non-Zip64) format, which is all an extension needs. */
const MAX_UINT32 = 0xffffffff;
const MAX_ENTRIES = 0xffff;

const encoder = new TextEncoder();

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

/** Every regular file under root as a root-relative path with `/` separators, sorted. */
function listFiles(root) {
  const found = [];
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        found.push(path.relative(root, full).split(path.sep).join('/'));
      }
    }
  };
  walk(root);
  // Default sort compares UTF-16 code units, which does not depend on the locale.
  return found.sort();
}

function localHeader(entry) {
  const header = new Uint8Array(30 + entry.name.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, LOCAL_HEADER_SIGNATURE, true);
  view.setUint16(4, ZIP_VERSION, true);
  view.setUint16(6, FLAG_UTF8, true);
  view.setUint16(8, entry.method, true);
  view.setUint16(10, DOS_TIME, true);
  view.setUint16(12, DOS_DATE, true);
  view.setUint32(14, entry.crc, true);
  view.setUint32(18, entry.data.length, true);
  view.setUint32(22, entry.size, true);
  view.setUint16(26, entry.name.length, true);
  view.setUint16(28, 0, true); // extra field length
  header.set(entry.name, 30);
  return header;
}

function centralHeader(entry) {
  const header = new Uint8Array(46 + entry.name.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, CENTRAL_HEADER_SIGNATURE, true);
  view.setUint16(4, ZIP_VERSION, true); // version made by (MS-DOS)
  view.setUint16(6, ZIP_VERSION, true); // version needed to extract
  view.setUint16(8, FLAG_UTF8, true);
  view.setUint16(10, entry.method, true);
  view.setUint16(12, DOS_TIME, true);
  view.setUint16(14, DOS_DATE, true);
  view.setUint32(16, entry.crc, true);
  view.setUint32(20, entry.data.length, true);
  view.setUint32(24, entry.size, true);
  view.setUint16(28, entry.name.length, true);
  view.setUint16(30, 0, true); // extra field length
  view.setUint16(32, 0, true); // comment length
  view.setUint16(34, 0, true); // disk number start
  view.setUint16(36, 0, true); // internal attributes
  view.setUint32(38, 0, true); // external attributes
  view.setUint32(42, entry.offset, true);
  header.set(entry.name, 46);
  return header;
}

function endOfCentralDirectory(count, size, offset) {
  const record = new Uint8Array(22);
  const view = new DataView(record.buffer);
  view.setUint32(0, END_OF_CENTRAL_SIGNATURE, true);
  view.setUint16(4, 0, true); // this disk
  view.setUint16(6, 0, true); // disk with the central directory
  view.setUint16(8, count, true);
  view.setUint16(10, count, true);
  view.setUint32(12, size, true);
  view.setUint32(16, offset, true);
  view.setUint16(20, 0, true); // comment length
  return record;
}

/**
 * Zips every regular file under `sourceDir` into `zipFile`, creating the parent folder of
 * `zipFile` if needed and replacing any existing file.
 *
 * Entry names are relative to `sourceDir` (so its contents sit at the archive root), use
 * `/` separators, are UTF-8 and are sorted. Every entry has the same fixed timestamp, and
 * non-empty files are deflated while empty files are stored, so the same input always
 * gives byte-identical output. Directories get no entries of their own; symbolic links
 * are skipped. A `zipFile` inside `sourceDir` is never included in itself. Throws if
 * `sourceDir` is not a folder or the archive would exceed the classic zip limits.
 *
 * @param {string} sourceDir Folder whose contents are zipped.
 * @param {string} zipFile Path of the archive to write.
 * @returns {string[]} The entry names written, in archive order.
 */
export function zipDirectory(sourceDir, zipFile) {
  const root = path.resolve(sourceDir);
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    throw new Error(`${root} is not a folder`);
  }
  const target = path.resolve(zipFile);
  const names = listFiles(root).filter((name) => path.resolve(root, name) !== target);
  if (names.length > MAX_ENTRIES) {
    throw new Error(`too many files to zip: ${names.length}`);
  }

  const parts = [];
  const entries = [];
  let offset = 0;
  for (const name of names) {
    const raw = readFileSync(path.join(root, ...name.split('/')));
    const method = raw.length === 0 ? METHOD_STORED : METHOD_DEFLATE;
    const data = method === METHOD_STORED ? raw : deflateRawSync(raw, { level: 9 });
    if (raw.length > MAX_UINT32 || data.length > MAX_UINT32) {
      throw new Error(`file too large to zip: ${name}`);
    }
    const entry = {
      name: encoder.encode(name),
      method,
      crc: crc32(raw),
      size: raw.length,
      data,
      offset,
    };
    const header = localHeader(entry);
    parts.push(header, data);
    entries.push(entry);
    offset += header.length + data.length;
    if (offset > MAX_UINT32) {
      throw new Error('archive too large for the classic zip format');
    }
  }

  const centralOffset = offset;
  let centralSize = 0;
  for (const entry of entries) {
    const header = centralHeader(entry);
    parts.push(header);
    centralSize += header.length;
  }
  parts.push(endOfCentralDirectory(entries.length, centralSize, centralOffset));

  const archive = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let cursor = 0;
  for (const part of parts) {
    archive.set(part, cursor);
    cursor += part.length;
  }

  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, archive);
  return names;
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && path.resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  const distDir = fileURLToPath(new URL('../dist/', import.meta.url));
  const packageFile = fileURLToPath(new URL('../package.json', import.meta.url));
  try {
    if (!existsSync(distDir) || !statSync(distDir).isDirectory()) {
      throw new Error(`${distDir} does not exist. Run "npm run build" first.`);
    }
    const version = JSON.parse(readFileSync(packageFile, 'utf8')).version;
    if (typeof version !== 'string' || !/^[0-9A-Za-z.+-]+$/.test(version)) {
      throw new Error(`package.json has no usable version: ${JSON.stringify(version)}`);
    }
    const zipFile = fileURLToPath(
      new URL(`../release/bad-reception-${version}.zip`, import.meta.url),
    );
    const names = zipDirectory(distDir, zipFile);
    console.log(`wrote ${zipFile} (${names.length} files)`);
  } catch (error) {
    console.error(`zip failed: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
