import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stripComments } from '../source-scan';

// Chrome is reached only through the adapters in src/platform/ (Requirement 15.8).
// Comments and string contents are removed first, because doc comments outside
// src/platform/ mention chrome.* APIs by name.

const srcDir = new URL('../../src/', import.meta.url);
const files = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
  .map((path) => path.replaceAll('\\', '/'))
  .filter((path) => path.endsWith('.ts'))
  .sort();
const outsidePlatform = files.filter((path) => !path.startsWith('platform/'));

const chromeUse = /\bchrome\s*(\?\.|\.|\[)/;

function code(path: string): string {
  return stripComments(readFileSync(new URL(path, srcDir), 'utf8'), true);
}

describe('chrome boundary', () => {
  it('finds source files in every top-level folder', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        'background/events.ts',
        'background/worker.ts',
        'content/shared/report.ts',
        'engine/settle.ts',
        'intent/classify.ts',
        'platform/storage.ts',
      ]),
    );
  });

  it('detects chrome use in the platform adapters', () => {
    expect(chromeUse.test(code('platform/storage.ts'))).toBe(true);
  });

  it.each(outsidePlatform)('src/%s does not use chrome.', (path) => {
    expect(chromeUse.test(code(path))).toBe(false);
  });
});
