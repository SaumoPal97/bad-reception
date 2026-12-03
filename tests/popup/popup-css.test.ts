import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Chrome sizes an extension popup to its document, up to 600 px tall. The document grows by
// about 14 px when a session's Outcome_Text appears, so nothing may fix the height of html
// or body, or clip them (device-frame Requirement 10.6).

const css = readFileSync(new URL('../../src/popup/popup.css', import.meta.url), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** The declarations of every rule whose selector list names `html` or `body` on its own. */
function rootDeclarations(): string[] {
  const out: string[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? '').split(',').map((s) => s.trim());
    if (selectors.some((s) => s === 'html' || s === 'body' || s === ':root')) {
      out.push(match[2] ?? '');
    }
  }
  return out;
}

describe('popup height', () => {
  it('finds the html and body rules', () => {
    expect(rootDeclarations().length).toBeGreaterThanOrEqual(2);
  });

  it('never fixes or clips the height of html or body', () => {
    for (const block of rootDeclarations()) {
      expect(block).not.toMatch(/(^|[;\s])(min-|max-)?height\s*:/);
      expect(block).not.toMatch(/(^|[;\s])(block-size|min-block-size|max-block-size)\s*:/);
      expect(block).not.toMatch(/(^|[;\s])overflow(-y)?\s*:\s*(hidden|clip)/);
    }
  });
});
