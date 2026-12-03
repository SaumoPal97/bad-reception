/**
 * Helpers for tests that scan source text for forbidden code.
 *
 * Doc comments in `src/` often name the APIs a module avoids ("uses no Chrome
 * API, DOM ..." or "Chrome clears `chrome.runtime.id`"), so scans run on the
 * code with comments removed. Line breaks are kept so positions stay roughly
 * where they were.
 */

function blank(text: string): string {
  return text.replace(/[^\n]/g, ' ');
}

/**
 * The source with every `//` and `/* *\/` comment replaced by spaces. String and
 * template literals are kept as they are, or blanked between their quotes when
 * `blankStrings` is true, so a comment marker inside a string (such as
 * `'*://host/*'`) never starts a comment. Regex literals are not recognised, so
 * a regex holding a quote or a comment marker would confuse it; `src/` has none.
 */
export function stripComments(source: string, blankStrings = false): string {
  let out = '';
  let i = 0;
  while (i < source.length) {
    const ch = source.charAt(i);
    const next = source.charAt(i + 1);
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      i = end === -1 ? source.length : end;
    } else if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      out += blank(source.slice(i, stop));
      i = stop;
    } else if (ch === "'" || ch === '"' || ch === '`') {
      let j = i + 1;
      while (j < source.length && source.charAt(j) !== ch) {
        j += source.charAt(j) === '\\' ? 2 : 1;
      }
      const body = source.slice(i + 1, Math.min(j, source.length));
      out += ch + (blankStrings ? blank(body) : body) + (j < source.length ? ch : '');
      i = j + 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/** Every module specifier in `import ... from`, `export ... from` and `import(...)`. */
export function importSpecifiers(source: string): string[] {
  const code = stripComments(source);
  const pattern = /\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;
  return Array.from(code.matchAll(pattern), (match) => match[1] ?? '');
}
