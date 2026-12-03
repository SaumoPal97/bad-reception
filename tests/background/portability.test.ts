import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importSpecifiers, stripComments } from '../source-scan';

// The Event_Reducer and Message_Validator must stay pure (Requirements 19.2, 19.3,
// 19.4). Comments and string contents are removed first, because the doc comments
// name the very APIs these modules avoid.

const dir = new URL('../../src/background/', import.meta.url);
const files = ['events.ts', 'messages.ts'] as const;

const forbidden: readonly [string, RegExp][] = [
  ['chrome', /\bchrome\b/],
  ['document', /\bdocument\b/],
  ['window', /\bwindow\b/],
  ['setTimeout', /\bsetTimeout\b/],
  ['setInterval', /\bsetInterval\b/],
  ['performance', /\bperformance\b/],
  ['Date.now', /\bDate\s*\.\s*now\b/],
  ['export default', /\bexport\s+default\b/],
  [
    'any type',
    /(:\s*any\b|\bas\s+any\b|<\s*any\b|,\s*any\s*>|\bany\s*\[\]|[|&]\s*any\b|\bany\s*[|&])/,
  ],
];

const forbiddenImport = /(^|\/)(platform|content|popup)(\/|$)/;

function read(name: string): string {
  return readFileSync(new URL(name, dir), 'utf8');
}

describe('background logic portability', () => {
  it.each(files)('%s uses no Chrome, DOM, timer, clock, default export or any type', (name) => {
    const code = stripComments(read(name), true);
    for (const [label, pattern] of forbidden) {
      expect(pattern.test(code), `${name} contains ${label}`).toBe(false);
    }
  });

  it.each(files)('%s imports nothing from platform/, content/ or popup/', (name) => {
    const specifiers = importSpecifiers(read(name));
    expect(specifiers.length, `${name} has imports`).toBeGreaterThan(0);
    for (const specifier of specifiers) {
      expect(forbiddenImport.test(specifier), `${name} imports ${specifier}`).toBe(false);
    }
  });

  it('finds forbidden code that a comment would otherwise hide', () => {
    const source = [
      '/** Uses no chrome.storage, document or window. */',
      "const a = 'Date.now';",
      'const b = Date.now();',
      'let c: any;',
      "import { x } from '../platform/storage';",
    ].join('\n');
    const code = stripComments(source, true);
    expect(/\bchrome\b/.test(code)).toBe(false);
    expect(/\bdocument\b/.test(code)).toBe(false);
    expect(code.match(/\bDate\s*\.\s*now\b/g)).toHaveLength(1);
    expect(/:\s*any\b/.test(code)).toBe(true);
    expect(importSpecifiers(source)).toEqual(['../platform/storage']);
  });
});
