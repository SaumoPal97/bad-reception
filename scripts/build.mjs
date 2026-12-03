// Build: writes the loadable extension into dist/ with Vite's JavaScript API
// (Requirements 17.1-17.4, 17.6, and popup Requirement 21). Four passes share one
// output folder:
//   1. the service worker as one ES module file, dist/service-worker.js, plus a copy
//      of public/ (manifest and icons);
//   2. content/tv.js and 3. content/phone.js, each one self-contained classic script
//      (IIFE) with every import inlined, so Chrome can inject it without modules;
//   4. popup.js, the popup as one self-contained classic script (IIFE), plus popup.html
//      and popup.css copied from src/popup/ by a small inline plugin. This pass neither
//      empties dist/ nor copies public/.
// Every pass sets `configFile: false`, so no vite.config is read and Vitest's own
// config is untouched (Requirement 17.7).
//
// `node scripts/build.mjs` runs the passes in order (the first empties dist/), then runs
// the Dist_Check and sets a non-zero exit code on any build error or problem.
// `node scripts/build.mjs --watch` deletes dist/ once, then starts all four passes in
// Vite watch mode with `emptyOutDir: false`. Emptying is turned off in watch mode
// because each pass rebuilds on its own: a pass that emptied dist/ on rebuild would
// delete the other passes' bundles. The Dist_Check is not run in watch mode.

import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { checkDist } from './dist-check.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');

/**
 * The Vite config for one pass.
 *
 * @param {object} options
 * @param {string} options.entry Source file, relative to the repo root.
 * @param {'es' | 'iife'} options.format Output format.
 * @param {string} options.fileName Output path inside dist/, as named in the manifest.
 * @param {string} [options.name] Global name Vite requires for an IIFE bundle.
 * @param {boolean} options.copyPublic Whether this pass copies public/ into dist/.
 * @param {boolean} options.emptyOutDir Whether this pass empties dist/ first.
 * @param {boolean} options.watch Whether to rebuild on source changes.
 * @param {import('vite').Plugin[]} [options.plugins] Extra plugins for this pass only.
 */
function passConfig({
  entry,
  format,
  fileName,
  name,
  copyPublic,
  emptyOutDir,
  watch,
  plugins = [],
}) {
  return {
    configFile: false,
    root: rootDir,
    mode: 'production',
    logLevel: 'info',
    plugins,
    publicDir: copyPublic ? publicDir : false,
    // Library mode leaves `process.env.NODE_ENV` in place; a browser has no `process`.
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      outDir: distDir,
      emptyOutDir,
      copyPublicDir: copyPublic,
      target: 'chrome120',
      // Readable output: easier to review and keeps the Dist_Check patterns honest.
      minify: false,
      sourcemap: false,
      cssCodeSplit: false,
      modulePreload: { polyfill: false },
      reportCompressedSize: false,
      watch: watch ? {} : null,
      lib: {
        entry: path.join(rootDir, entry),
        formats: [format],
        fileName: () => fileName,
        ...(name === undefined ? {} : { name }),
      },
      rollupOptions: {
        output: {
          // One file per entry: no chunks that would need loading at run time.
          inlineDynamicImports: true,
        },
      },
    },
  };
}

/**
 * Copies the popup page and stylesheet into dist/ as `popup.html` and `popup.css`
 * (popup Requirement 21.1). Both are plain files: popup.html already links `popup.css`
 * and loads `popup.js`, and main.ts imports no CSS, so Vite has nothing to rewrite or
 * bundle. Each file is registered as a watch file at the start of every build and read
 * when the bundle is written, so watch mode re-emits the current text after any change
 * to either file (Requirement 21.4).
 */
function popupStaticFiles() {
  const files = [
    { source: path.join(rootDir, 'src/popup/popup.html'), fileName: 'popup.html' },
    { source: path.join(rootDir, 'src/popup/popup.css'), fileName: 'popup.css' },
  ];
  return {
    name: 'bad-reception-popup-static-files',
    buildStart() {
      for (const { source } of files) {
        this.addWatchFile(source);
      }
    },
    generateBundle() {
      for (const { source, fileName } of files) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(source, 'utf8') });
      }
    },
  };
}

/** The four passes, in the order a one-off build runs them. */
function passes(watch) {
  return [
    passConfig({
      entry: 'src/background/service-worker.ts',
      format: 'es',
      fileName: 'service-worker.js',
      copyPublic: true,
      emptyOutDir: !watch,
      watch,
    }),
    passConfig({
      entry: 'src/content/tv/index.ts',
      format: 'iife',
      fileName: 'content/tv.js',
      name: 'BadReceptionTv',
      copyPublic: false,
      emptyOutDir: false,
      watch,
    }),
    passConfig({
      entry: 'src/content/phone/index.ts',
      format: 'iife',
      fileName: 'content/phone.js',
      name: 'BadReceptionPhone',
      copyPublic: false,
      emptyOutDir: false,
      watch,
    }),
    passConfig({
      entry: 'src/popup/main.ts',
      format: 'iife',
      fileName: 'popup.js',
      name: 'BadReceptionPopup',
      copyPublic: false,
      emptyOutDir: false,
      watch,
      plugins: [popupStaticFiles()],
    }),
  ];
}

function describeError(error) {
  return error instanceof Error ? error.message : String(error);
}

async function buildOnce() {
  try {
    for (const config of passes(false)) {
      await build(config);
    }
  } catch (error) {
    console.error(`build failed: ${describeError(error)}`);
    process.exitCode = 1;
    return;
  }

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

async function buildWatch() {
  try {
    rmSync(distDir, { recursive: true, force: true });
    // Vite logs each rebuild and any build error itself; the watchers keep Node running.
    await Promise.all(passes(true).map((config) => build(config)));
  } catch (error) {
    console.error(`watch build failed to start: ${describeError(error)}`);
    process.exitCode = 1;
  }
}

if (process.argv.includes('--watch')) {
  await buildWatch();
} else {
  await buildOnce();
}
