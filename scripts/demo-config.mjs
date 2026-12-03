// The Vite config for the try-it page's Demo_Build and Demo_Server. Kept in its own module
// so a test can check it without running a build.

import path from 'node:path';

/** The Demo_Server's address. */
export const DEMO_HOST = '127.0.0.1';
export const DEMO_PORT = 4174;

/**
 * The one Vite config for `npm run build:demo` and `npm run demo`.
 *
 * Invariants: `configFile: false`, so no vite.config or Vitest config is read; the root is
 * `<rootDir>/src/demo` and the output `<rootDir>/dist-demo`, emptied first, never `dist/`
 * or `.fixture/`; `base: './'` and `assetsInlineLimit: 0`, so every asset reference is
 * relative and the icon stays a file; no module-preload polyfill (the page's policy allows
 * no inline script); minified with esbuild for Chrome 120, no source maps; the preview
 * server listens on 127.0.0.1:4174 only, fails rather than picks another port, and opens
 * no browser.
 *
 * @param {string} rootDir the repository root, absolute
 */
export function demoViteConfig(rootDir) {
  return {
    configFile: false,
    root: path.join(rootDir, 'src', 'demo'),
    base: './',
    mode: 'production',
    logLevel: 'info',
    publicDir: false,
    build: {
      outDir: path.join(rootDir, 'dist-demo'),
      emptyOutDir: true,
      target: 'chrome120',
      minify: 'esbuild',
      sourcemap: false,
      modulePreload: { polyfill: false },
      assetsInlineLimit: 0,
      reportCompressedSize: false,
    },
    preview: { host: DEMO_HOST, port: DEMO_PORT, strictPort: true, open: false },
  };
}
