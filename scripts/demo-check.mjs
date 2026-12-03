// Demo_Check: inspects the built try-it page in dist-demo/ and reports anything that
// would break the page's rules (try-it-page Requirements 2.6, 2.7, 2.8, 5.5, 19.6).
// Uses only Node built-ins, never throws, and returns its problems as strings, so the
// Demo_Build can print them and tests can run it against sample folders.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { TextDecoder } from 'node:util';
import { FORBIDDEN_CODE } from './dist-check.mjs';

/** The fixed start of every non-empty REPO_URL. */
const REPO_PREFIX = 'https://github.com/';

/** Letters and digits, with single hyphens only between them. */
const OWNER_PATTERN = /^[A-Za-z0-9](?:-?[A-Za-z0-9])*$/;

/** Letters, digits, `.`, `_` and `-`. */
const REPO_PATTERN = /^[A-Za-z0-9._-]+$/;

const OWNER_MAX = 39;
const REPO_MAX = 100;

/** The built script and stylesheet budget, in bytes (Requirement 19.6). */
const BUDGET_BYTES = 400 * 1024;

/**
 * Policy directives the page must declare, each with the exact source list it must
 * have (Requirement 2.2). Any other source in one of these directives weakens it.
 */
const REQUIRED_POLICY = [
  { name: 'default-src', sources: ["'self'"] },
  { name: 'script-src', sources: ["'self'"] },
  { name: 'connect-src', sources: ["'none'"] },
  { name: 'font-src', sources: ["'none'"] },
  { name: 'object-src', sources: ["'none'"] },
  { name: 'base-uri', sources: ["'none'"] },
  { name: 'form-action', sources: ["'none'"] },
];

/**
 * Chrome extension APIs and browser storage no built script may name (Requirement 2.6).
 * The Chrome patterns allow spaces around the dot, optional chaining and bracket access.
 */
const DEMO_FORBIDDEN_CODE = [
  ...['runtime', 'storage', 'alarms', 'tabs'].map((api) => ({
    label: `chrome.${api}`,
    pattern: new RegExp(
      `\\bchrome\\s*(?:\\?\\.|\\.)\\s*${api}\\b|\\bchrome\\s*(?:\\?\\.)?\\s*\\[\\s*["'\`]${api}["'\`]\\s*\\]`,
    ),
  })),
  { label: 'localStorage', pattern: /\blocalStorage\b/ },
  { label: 'sessionStorage', pattern: /\bsessionStorage\b/ },
  { label: 'indexedDB', pattern: /\bindexedDB\b/ },
];

/** A font file name or extension (Requirement 2.7). */
const FONT_NAME = /\.(?:woff2?|ttf|otf)\b/i;

/** An `http:` or `https:` URL, up to the first character that cannot be part of one. */
const WEB_URL = /(?<![A-Za-z0-9+.-])https?:[^\s"'`<>()\\]*/gi;

/** A stylesheet `url(...)`, with or without quotes. */
const CSS_URL = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi;

/** A URL with a scheme or a protocol-relative or root-relative one. */
const ABSOLUTE_URL = /^(?:[a-z][a-z0-9+.-]*:|\/)/i;

/**
 * The REPO_URL declaration line in src/demo/links.ts, written strictly. The optional
 * `: string` annotation keeps the constant's type wide in TypeScript.
 */
const REPO_LINE =
  /^export const REPO_URL(?:: string)? = (?:'([^'\\\r\n]*)'|"([^"\\\r\n]*)");[ \t]*$/;

/** Any line that starts declaring an exported REPO_URL, strict or not. */
const REPO_DECLARATION = /^\s*export\s+(?:const|let|var)\s+REPO_URL\b/;

/** The files the Demo_Build writes as text and the check scans. */
const TEXT_FILE = /\.(?:html|m?js|css)$/i;
const SCRIPT_FILE = /\.m?js$/i;
const STYLE_FILE = /\.css$/i;
const FONT_FILE = /\.(?:woff2?|ttf|otf)$/i;

/**
 * Reads REPO_URL from the text of src/demo/links.ts.
 *
 * Invariants: pure and never throws. Returns `{ ok: true, value }` exactly when the
 * source holds one line declaring an exported REPO_URL and that line is
 * `export const REPO_URL = '<value>';` or `export const REPO_URL: string = '<value>';`
 * (single or double quotes, no escapes, nothing
 * else on the line but trailing spaces); otherwise `{ ok: false }`. Lines inside doc
 * comments start with `*` and never count. The value is not validated here.
 *
 * @param {string | Uint8Array} source
 * @returns {{ ok: true, value: string } | { ok: false }}
 */
export function readRepoUrl(source) {
  try {
    const text =
      typeof source === 'string'
        ? source
        : source instanceof Uint8Array
          ? new TextDecoder().decode(source)
          : undefined;
    if (text === undefined) return { ok: false };
    const declarations = text.split(/\r?\n/).filter((line) => REPO_DECLARATION.test(line));
    if (declarations.length !== 1) return { ok: false };
    const match = REPO_LINE.exec(declarations[0]);
    if (match === null) return { ok: false };
    return { ok: true, value: match[1] ?? match[2] ?? '' };
  } catch {
    return { ok: false };
  }
}

/**
 * Whether a string is a valid REPO_URL: the same rule as `isRepoUrl` in
 * src/demo/links.ts, written again because this script cannot import TypeScript.
 *
 * Invariants: pure, total and never throws; false for any non-string; true exactly for
 * the empty string and for `https://github.com/<owner>/<repo>` (scheme and host written
 * exactly so) where owner is 1 to 39 letters, digits and single inner hyphens, repo is
 * 1 to 100 letters, digits, `.`, `_` and `-` that is not `.` or `..` and is not
 * `<owner>.github.io` in any case, with no trailing slash, query or fragment. It agrees
 * with `isRepoUrl` on every string (Property 11).
 *
 * @param {string} url
 * @returns {boolean}
 */
export function isValidRepoUrl(url) {
  if (typeof url !== 'string') return false;
  if (url === '') return true;
  if (!url.startsWith(REPO_PREFIX)) return false;
  const parts = url.slice(REPO_PREFIX.length).split('/');
  if (parts.length !== 2) return false;
  const [owner, repo] = parts;
  if (owner.length > OWNER_MAX || !OWNER_PATTERN.test(owner)) return false;
  if (repo.length > REPO_MAX || !REPO_PATTERN.test(repo) || repo === '.' || repo === '..') {
    return false;
  }
  return repo.toLowerCase() !== `${owner.toLowerCase()}.github.io`;
}

/**
 * Checks a built try-it page folder.
 *
 * Invariants: never throws; returns an empty list exactly when no rule below is broken,
 * otherwise one human-readable line per problem, in a fixed order. It reports: a
 * missing or unreadable folder or `index.html`; a REPO_URL that could not be read, is
 * empty or is invalid; a missing or weakened Content-Security-Policy meta tag; a
 * `script` without `src` or an `on…` attribute; an absolute `src`, `href` or stylesheet
 * `url(` other than REPO_URL-prefixed and `data:` addresses; no relative icon link
 * naming a file in the folder; forbidden code, Chrome APIs or storage in a built
 * script; a font file or font file name; an `http:` or `https:` URL other than
 * REPO_URL-prefixed ones and `http://www.w3.org/` ones; built scripts and stylesheets
 * over 400 KB together. It only reads files.
 *
 * @param {string} dir Folder holding the built index.html and its assets.
 * @param {{ ok: boolean, value?: string }} repo The result of `readRepoUrl`.
 * @returns {string[]}
 */
export function checkDemo(dir, repo) {
  try {
    return checkDemoUnsafe(dir, repo);
  } catch (error) {
    return [`demo check could not finish: ${describeError(error)}`];
  }
}

function checkDemoUnsafe(dir, repo) {
  const problems = [];
  const repoUrl = checkRepo(repo, problems);

  const root = path.resolve(String(dir));
  if (!isDirectory(root)) {
    problems.push(`the folder ${root} is missing or unreadable`);
    return problems;
  }
  const files = listFiles(root);
  if (files === undefined) {
    problems.push(`the folder ${root} is missing or unreadable`);
    return problems;
  }

  const html = readText(path.join(root, 'index.html'));
  if (html === undefined) {
    problems.push('index.html is missing or unreadable');
  } else {
    checkPage(root, html, repoUrl, problems);
  }

  const texts = [];
  let budget = 0;
  for (const file of files) {
    if (FONT_FILE.test(file)) {
      problems.push(`the folder holds a font file: ${file}`);
    }
    if (SCRIPT_FILE.test(file) || STYLE_FILE.test(file)) {
      budget += fileSize(path.join(root, file));
    }
    if (TEXT_FILE.test(file)) {
      const text = readText(path.join(root, file));
      if (text === undefined) {
        problems.push(`${file} is unreadable`);
      } else {
        texts.push({ file, text });
      }
    }
  }

  for (const { file, text } of texts) {
    if (SCRIPT_FILE.test(file)) {
      for (const { label, pattern } of [...FORBIDDEN_CODE, ...DEMO_FORBIDDEN_CODE]) {
        if (pattern.test(text)) {
          problems.push(`script ${file} contains ${label}`);
        }
      }
    }
    if (STYLE_FILE.test(file)) {
      for (const url of cssUrls(text)) {
        if (isAbsoluteAddress(url, repoUrl)) {
          problems.push(`stylesheet ${file} has an absolute url(): ${url}`);
        }
      }
    }
    if (FONT_NAME.test(text)) {
      problems.push(`${file} names a font file`);
    }
    for (const url of new Set(text.match(WEB_URL) ?? [])) {
      if (!isAllowedWebUrl(url, repoUrl)) {
        problems.push(`${file} contains a URL other than REPO_URL: ${url}`);
      }
    }
  }

  if (budget > BUDGET_BYTES) {
    problems.push(
      `built scripts and stylesheets are ${budget} bytes, over the budget of ${BUDGET_BYTES}`,
    );
  }

  return problems;
}

/** Reports an unusable REPO_URL; returns it when it is valid and non-empty. */
function checkRepo(repo, problems) {
  if (typeof repo !== 'object' || repo === null || repo.ok !== true) {
    problems.push(
      "REPO_URL could not be read: src/demo/links.ts needs one line `export const REPO_URL = '…';`",
    );
    return undefined;
  }
  const value = repo.value;
  if (value === '') {
    problems.push('REPO_URL is empty, so the page would have no Source_Link');
    return undefined;
  }
  if (typeof value !== 'string' || !isValidRepoUrl(value)) {
    problems.push(`REPO_URL is not a valid repository address: ${String(value)}`);
    return undefined;
  }
  return value;
}

/** Checks index.html: policy, scripts, handlers, absolute addresses and the icon. */
function checkPage(root, html, repoUrl, problems) {
  const tags = htmlTags(html);

  const policies = tags.filter(
    (tag) =>
      tag.name === 'meta' &&
      attributeOf(tag, 'http-equiv')?.trim().toLowerCase() === 'content-security-policy',
  );
  if (policies.length === 0) {
    problems.push('index.html has no Content-Security-Policy meta tag');
  }
  for (const tag of policies) {
    checkPolicy(attributeOf(tag, 'content') ?? '', problems);
  }

  let hasIcon = false;
  for (const tag of tags) {
    for (const attribute of tag.attributes) {
      if (attribute.name.startsWith('on')) {
        problems.push(`index.html has an inline handler attribute: ${attribute.name}`);
      }
      if (
        (attribute.name === 'src' || attribute.name === 'href') &&
        isAbsoluteAddress(attribute.value.trim(), repoUrl)
      ) {
        problems.push(`index.html has an absolute ${attribute.name}: ${attribute.value.trim()}`);
      }
    }
    if (tag.name === 'script') {
      const src = attributeOf(tag, 'src');
      if (src === undefined) {
        problems.push('index.html has an inline script (a script element without a src)');
      } else if (src.trim() === '') {
        problems.push('index.html has a script element with an empty src');
      }
    }
    if (tag.name === 'link' && isIconLink(tag)) {
      hasIcon ||= namesFileInside(root, attributeOf(tag, 'href'));
    }
  }
  if (!hasIcon) {
    problems.push('index.html has no relative link rel="icon" naming a file in the folder');
  }
}

/** Checks one Content-Security-Policy value against REQUIRED_POLICY. */
function checkPolicy(content, problems) {
  const directives = new Map();
  for (const part of content.split(';')) {
    const tokens = part.trim().split(/\s+/).filter((token) => token !== '');
    if (tokens.length === 0) continue;
    const name = tokens[0].toLowerCase();
    // Browsers use the first occurrence of a directive and ignore the rest.
    if (!directives.has(name)) {
      directives.set(name, tokens.slice(1).map((token) => token.toLowerCase()));
    }
  }
  for (const { name, sources } of REQUIRED_POLICY) {
    const found = directives.get(name);
    if (found === undefined) {
      problems.push(`the Content-Security-Policy lacks ${name} ${sources.join(' ')}`);
      continue;
    }
    const exact =
      found.length === sources.length && found.every((source, i) => source === sources[i]);
    if (!exact) {
      problems.push(
        name === 'script-src'
          ? `the Content-Security-Policy script-src allows more than 'self': ${found.join(' ')}`
          : `the Content-Security-Policy weakens ${name}: ${found.join(' ')}`,
      );
    }
  }
}

/** Whether a link's rel names an icon (`icon` or `shortcut icon`). */
function isIconLink(tag) {
  const rel = attributeOf(tag, 'rel');
  return rel !== undefined && rel.toLowerCase().split(/\s+/).includes('icon');
}

/** Whether a relative href, read from index.html at the root, names a file inside it. */
function namesFileInside(root, href) {
  if (href === undefined) return false;
  const value = href.trim();
  if (value === '' || ABSOLUTE_URL.test(value)) return false;
  let file = value.replace(/[?#].*$/, '');
  try {
    file = decodeURIComponent(file);
  } catch {
    return false;
  }
  const resolved = path.resolve(root, file);
  const relative = path.relative(root, resolved);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return false;
  return isFile(resolved);
}

/** Whether an address is absolute and not one of the allowed kinds. */
function isAbsoluteAddress(value, repoUrl) {
  if (!ABSOLUTE_URL.test(value)) return false;
  if (/^data:/i.test(value)) return false;
  return !isRepoAddress(value, repoUrl);
}

/** Whether a web URL found in a built file is allowed (Requirement 2.7). */
function isAllowedWebUrl(url, repoUrl) {
  return url.startsWith('http://www.w3.org/') || isRepoAddress(url, repoUrl);
}

/** Whether an address is REPO_URL or starts with it; never when REPO_URL is unusable. */
function isRepoAddress(value, repoUrl) {
  return repoUrl !== undefined && value.startsWith(repoUrl);
}

/** The addresses inside every `url(...)` of a stylesheet, comments removed. */
function cssUrls(css) {
  const text = css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, '');
  const urls = [];
  for (const match of text.matchAll(CSS_URL)) {
    urls.push((match[1] ?? match[2] ?? match[3] ?? '').trim());
  }
  return urls;
}

/** The value of a tag's attribute, or undefined when it has none. */
function attributeOf(tag, name) {
  return tag.attributes.find((attribute) => attribute.name === name)?.value;
}

/**
 * The start tags of an HTML page, with lower-cased names and attribute names, as in
 * the Dist_Check. Heuristic, not a full HTML parser: comments are removed first, quoted
 * attribute values may contain `>`, and the text inside `script` and `style` is
 * skipped so code is not read as tags.
 */
function htmlTags(html) {
  const text = html.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  const lower = text.toLowerCase();
  const tags = [];
  const tagPattern = /<([a-zA-Z][^\s/>]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/g;
  let match;
  while ((match = tagPattern.exec(text)) !== null) {
    const name = match[1].toLowerCase();
    tags.push({ name, attributes: htmlAttributes(match[2]) });
    if (name === 'script' || name === 'style') {
      const close = lower.indexOf(`</${name}`, tagPattern.lastIndex);
      tagPattern.lastIndex = close === -1 ? text.length : close;
    }
  }
  return tags;
}

/** The attributes in the text of a start tag after its name, with entities decoded. */
function htmlAttributes(body) {
  const attributes = [];
  const pattern = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = pattern.exec(body)) !== null) {
    attributes.push({
      name: match[1].toLowerCase(),
      value: decodeEntities(match[2] ?? match[3] ?? match[4] ?? ''),
    });
  }
  return attributes;
}

/** Decodes the few character references a built attribute value may hold. */
function decodeEntities(value) {
  const named = { quot: '"', apos: "'", amp: '&', lt: '<', gt: '>' };
  return value.replace(ENTITY, (whole, dec, hex, name) => {
    if (dec !== undefined) return safeCodePoint(Number.parseInt(dec, 10), whole);
    if (hex !== undefined) return safeCodePoint(Number.parseInt(hex, 16), whole);
    return named[name.toLowerCase()] ?? whole;
  });
}

/** A decimal, hexadecimal or common named character reference. */
const ENTITY = /&(?:#(\d+)|#x([0-9a-f]+)|(quot|apos|amp|lt|gt));/gi;

function safeCodePoint(code, fallback) {
  return Number.isInteger(code) && code >= 0 && code <= 0x10ffff
    ? String.fromCodePoint(code)
    : fallback;
}

/** Every file under root, as sorted root-relative paths with `/`, or undefined if unreadable. */
function listFiles(root) {
  const found = [];
  let readable = true;
  const walk = (folder, top) => {
    let entries;
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch {
      if (top) readable = false;
      return;
    }
    for (const entry of entries) {
      const full = path.join(folder, entry.name);
      if (entry.isDirectory()) {
        walk(full, false);
      } else if (entry.isFile()) {
        found.push(path.relative(root, full).split(path.sep).join('/'));
      }
    }
  };
  walk(root, true);
  return readable ? found.sort() : undefined;
}

function readText(file) {
  try {
    if (!isFile(file)) return undefined;
    return readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

function fileSize(file) {
  try {
    return statSync(file).size;
  } catch {
    return 0;
  }
}

function isFile(file) {
  try {
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function isDirectory(file) {
  try {
    return statSync(file).isDirectory();
  } catch {
    return false;
  }
}

function describeError(error) {
  return error instanceof Error ? error.message : String(error);
}
