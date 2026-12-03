/** The Demo_Server's host. */
export const DEMO_HOST: '127.0.0.1';

/** The Demo_Server's port. */
export const DEMO_PORT: 4174;

/** The Vite config `demoViteConfig` returns. */
export interface DemoViteConfig {
  readonly configFile: false;
  readonly root: string;
  readonly base: './';
  readonly mode: 'production';
  readonly logLevel: 'info';
  readonly publicDir: false;
  readonly build: {
    readonly outDir: string;
    readonly emptyOutDir: true;
    readonly target: 'chrome120';
    readonly minify: 'esbuild';
    readonly sourcemap: false;
    readonly modulePreload: { readonly polyfill: false };
    readonly assetsInlineLimit: 0;
    readonly reportCompressedSize: false;
  };
  readonly preview: {
    readonly host: '127.0.0.1';
    readonly port: 4174;
    readonly strictPort: true;
    readonly open: false;
  };
}

/** The Vite config for the Demo_Build and the Demo_Server, with paths under `rootDir`. */
export function demoViteConfig(rootDir: string): DemoViteConfig;
