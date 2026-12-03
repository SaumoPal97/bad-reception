import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEMO_HOST, DEMO_PORT, demoViteConfig } from '../../scripts/demo-config.mjs';
import { stripComments } from '../source-scan';

// The Demo_Build and the Demo_Server (Requirements 1.1 to 1.7). Running a real build is
// left to the operator (task 23); these tests check the config and the wiring.

const rootUrl = new URL('../../', import.meta.url);
const rootDir = fileURLToPath(rootUrl);

function read(file: string): string {
  return readFileSync(new URL(file, rootUrl), 'utf8');
}

describe('demoViteConfig', () => {
  const config = demoViteConfig(rootDir);

  it('builds src/demo into dist-demo with relative paths and no config file', () => {
    expect(config.configFile).toBe(false);
    expect(config.root).toBe(path.join(rootDir, 'src', 'demo'));
    expect(config.base).toBe('./');
    expect(config.mode).toBe('production');
    expect(config.publicDir).toBe(false);
    expect(config.build.outDir).toBe(path.join(rootDir, 'dist-demo'));
    expect(path.basename(config.build.outDir)).toBe('dist-demo');
    expect(config.build.outDir).not.toBe(path.join(rootDir, 'dist'));
    expect(config.build.outDir).not.toBe(path.join(rootDir, '.fixture'));
    expect(config.build.emptyOutDir).toBe(true);
  });

  it('targets Chrome 120, minifies, inlines nothing and adds no preload polyfill', () => {
    expect(config.build.target).toBe('chrome120');
    expect(config.build.minify).toBe('esbuild');
    expect(config.build.sourcemap).toBe(false);
    expect(config.build.modulePreload).toEqual({ polyfill: false });
    expect(config.build.assetsInlineLimit).toBe(0);
    expect(config.build.reportCompressedSize).toBe(false);
  });

  it('previews at 127.0.0.1:4174 only', () => {
    expect(DEMO_HOST).toBe('127.0.0.1');
    expect(DEMO_PORT).toBe(4174);
    expect(config.preview).toEqual({ host: '127.0.0.1', port: 4174, strictPort: true, open: false });
  });
});

describe('npm scripts and ignores', () => {
  it('defines build:demo and demo (Requirement 1.1)', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.['build:demo']).toBe('node scripts/demo.mjs');
    expect(pkg.scripts?.demo).toBe('node scripts/demo.mjs --serve');
  });

  it('ignores dist-demo/ in git (Requirement 1.6)', () => {
    const lines = read('.gitignore').split(/\r?\n/).map((line) => line.trim());
    expect(lines).toContain('dist-demo/');
  });

  it('keeps the extension Build away from dist-demo (Requirement 1.5)', () => {
    expect(read('scripts/build.mjs')).not.toContain('dist-demo');
  });

  it('runs the Demo_Check after the build and fails on its problems', () => {
    const code = stripComments(read('scripts/demo.mjs'));
    expect(code).toContain('checkDemo(');
    expect(code).toContain('readRepoUrl(');
    expect(code).toMatch(/process\.exitCode = 1/);
    expect(code).not.toMatch(/['"`]dist['"`]/);
    expect(code).not.toContain('.fixture');
  });
});
