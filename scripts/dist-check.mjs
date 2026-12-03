// Dist_Check: inspects the built extension in dist/ and reports anything that would
// break in Chrome or break the product's rules (Requirements 16.2, 16.7, 17.3, 17.6).
// Uses only Node built-ins. Run as a script it checks dist/ at the repo root, prints
// each problem and sets a non-zero exit code; imported, `checkDist(dir)` returns the
// problems as strings so tests can run it against fixture folders.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The only permissions the manifest may declare (Requirement 16.2). */
const ALLOWED_PERMISSIONS = ['alarms', 'storage'];

/** Manifest keys that must be absent (Requirement 16.2). */
const FORBIDDEN_PERMISSION_KEYS = [
  'host_permissions',
  'optional_permissions',
  'optional_host_permissions',
];

/**
 * Code no bundle may contain (Requirement 16.7, 17.6). Word boundaries keep names
 * such as `prefetch(` or `medieval(` from matching; anything that does match fails
 * the build, so the patterns err on the side of reporting.
 */
const FORBIDDEN_CODE = [
  { label: 'eval(', pattern: /\beval\s*\(/ },
  { label: 'new Function', pattern: /\bnew\s+Function\b/ },
  { label: 'fetch(', pattern: /\bfetch\s*\(/ },
  { label: 'XMLHttpRequest', pattern: /\bXMLHttpRequest\b/ },
  { label: 'WebSocket', pattern: /\bWebSocket\b/ },
  { label: 'EventSource', pattern: /\bEventSource\b/ },
  { label: 'sendBeacon', pattern: /\bsendBeacon\b/ },
];

/**
 * A static `import` or `export` statement in a content bundle (Requirement 17.3).
 *
 * Heuristic: module statements can only appear at the top level, so in bundled output
 * they start the file or follow `;`, `}`, `)`, a newline or the `/` closing a comment.
 * After the keyword the pattern needs a token that only a module statement has there:
 * `import x from`, `import x,`, `import{`, `import*`, `import"side-effect"`, `export{`,
 * `export*`, or `export` followed by a declaration keyword. This keeps minified IIFE
 * code from matching on identifiers such as `exports`, property names such as
 * `{import:1}` or `a.export`, and `import.meta`. A string literal that happens to
 * contain text such as `;import{` would be reported; that errs towards failing.
 */
const MODULE_STATEMENT =
  /(?:^|[;})\n/])\s*(?:import(?:\s*[{*"'`]|\s+[\w$]+\s*(?:,|from\b))|export(?:\s*[{*]|\s+(?:default|const|let|var|function|class|async)\b))/;

/** A dynamic `import(...)` call, not a method such as `a.import(`. */
const DYNAMIC_IMPORT = /(?<![\w$.])import\s*\(/;

/**
 * Checks a built extension folder.
 *
 * Never throws: a missing or unparseable manifest, a missing file or an unreadable
 * bundle is reported as a problem. Returns an empty list when the folder passes.
 *
 * @param {string} dir Folder holding manifest.json and the built files.
 * @returns {string[]} One human-readable line per problem.
 */
export function checkDist(dir) {
  const root = path.resolve(dir);
  const problems = [];

  const manifestPath = path.join(root, 'manifest.json');
  if (!existsSync(manifestPath)) {
    return [`manifest.json is missing from ${root}`];
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    return [`manifest.json cannot be parsed: ${describeError(error)}`];
  }
  if (!isRecord(manifest)) {
    return ['manifest.json is not a JSON object'];
  }

  checkPermissions(manifest, problems);

  const workerFile = workerFileOf(manifest, problems);
  const contentFiles = contentFilesOf(manifest, problems);
  const named = [
    ...(workerFile === undefined ? [] : [workerFile]),
    ...contentFiles.js,
    ...contentFiles.css,
    ...iconFilesOf(manifest, problems),
  ];

  for (const file of new Set(named)) {
    const resolved = resolveInside(root, file);
    if (resolved === undefined) {
      problems.push(`manifest names a file outside the folder: ${file}`);
    } else if (!isFile(resolved)) {
      problems.push(`manifest names a missing file: ${file}`);
    }
  }

  for (const file of new Set(contentFiles.js)) {
    const source = readBundle(root, file);
    if (source === undefined) continue;
    if (MODULE_STATEMENT.test(source)) {
      problems.push(`content bundle ${file} contains an import or export statement`);
    }
    if (DYNAMIC_IMPORT.test(source)) {
      problems.push(`content bundle ${file} contains import(`);
    }
  }

  const manifestBundles =
    workerFile === undefined ? contentFiles.js : [workerFile, ...contentFiles.js];
  const bundles = new Set([
    ...manifestBundles.map((file) => toRelative(root, file)),
    ...listScripts(root),
  ]);
  for (const file of bundles) {
    const source = readBundle(root, file);
    if (source === undefined) continue;
    for (const { label, pattern } of FORBIDDEN_CODE) {
      if (pattern.test(source)) {
        problems.push(`bundle ${file} contains ${label}`);
      }
    }
  }

  return problems;
}

function checkPermissions(manifest, problems) {
  const permissions = manifest.permissions;
  if (!Array.isArray(permissions) || !permissions.every((p) => typeof p === 'string')) {
    problems.push('manifest permissions must be a list of strings');
  } else {
    const sorted = [...permissions].sort();
    const exact =
      sorted.length === ALLOWED_PERMISSIONS.length &&
      sorted.every((p, i) => p === ALLOWED_PERMISSIONS[i]);
    if (!exact) {
      problems.push(
        `manifest permissions must be exactly storage and alarms, found: ${JSON.stringify(permissions)}`,
      );
    }
  }
  for (const key of FORBIDDEN_PERMISSION_KEYS) {
    if (key in manifest) {
      problems.push(`manifest must not declare ${key}`);
    }
  }
}

function workerFileOf(manifest, problems) {
  const background = manifest.background;
  if (!isRecord(background) || typeof background.service_worker !== 'string') {
    problems.push('manifest does not name a background.service_worker');
    return undefined;
  }
  return background.service_worker;
}

function contentFilesOf(manifest, problems) {
  const js = [];
  const css = [];
  const entries = manifest.content_scripts;
  if (entries === undefined) return { js, css };
  if (!Array.isArray(entries)) {
    problems.push('manifest content_scripts must be a list');
    return { js, css };
  }
  entries.forEach((entry, index) => {
    if (!isRecord(entry)) {
      problems.push(`manifest content_scripts[${index}] is not an object`);
      return;
    }
    collectStrings(entry.js, `content_scripts[${index}].js`, js, problems);
    collectStrings(entry.css, `content_scripts[${index}].css`, css, problems);
  });
  return { js, css };
}

function collectStrings(value, label, into, problems) {
  if (value === undefined) return;
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
    problems.push(`manifest ${label} must be a list of file names`);
    return;
  }
  into.push(...value);
}

function iconFilesOf(manifest, problems) {
  const files = [];
  collectIcons(manifest.icons, 'icons', files, problems);
  if (isRecord(manifest.action)) {
    collectIcons(manifest.action.default_icon, 'action.default_icon', files, problems);
  }
  return files;
}

function collectIcons(value, label, into, problems) {
  if (value === undefined) return;
  if (typeof value === 'string') {
    into.push(value);
    return;
  }
  if (!isRecord(value) || !Object.values(value).every((v) => typeof v === 'string')) {
    problems.push(`manifest ${label} must map sizes to file names`);
    return;
  }
  into.push(...Object.values(value));
}

/** Resolves a manifest path inside root, or undefined if it escapes root. */
function resolveInside(root, file) {
  const resolved = path.resolve(root, file);
  const relative = path.relative(root, resolved);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    return undefined;
  }
  return resolved;
}

/** A manifest path as a root-relative path with `/` separators, so duplicates collapse. */
function toRelative(root, file) {
  const resolved = resolveInside(root, file);
  return resolved === undefined ? file : path.relative(root, resolved).split(path.sep).join('/');
}

/** Reads a bundle as text; a missing or unreadable file was already reported. */
function readBundle(root, file) {
  const resolved = resolveInside(root, file);
  if (resolved === undefined || !isFile(resolved)) return undefined;
  try {
    return readFileSync(resolved, 'utf8');
  } catch {
    return undefined;
  }
}

/** Every .js and .mjs file under root, as paths relative to root with `/` separators. */
function listScripts(root) {
  const found = [];
  const walk = (folder) => {
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && /\.m?js$/.test(entry.name)) {
        found.push(path.relative(root, full).split(path.sep).join('/'));
      }
    }
  };
  walk(root);
  return found;
}

function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describeError(error) {
  return error instanceof Error ? error.message : String(error);
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && path.resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  const distDir = fileURLToPath(new URL('../dist/', import.meta.url));
  const problems = checkDist(distDir);
  if (problems.length > 0) {
    console.error(`dist check found ${problems.length} problem(s) in ${distDir}:`);
    for (const problem of problems) {
      console.error(`  - ${problem}`);
    }
    process.exitCode = 1;
  } else {
    console.log(`dist check passed: ${distDir}`);
  }
}
