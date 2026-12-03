// Types for scripts/zip.mjs, so the TypeScript tests can import it without allowJs.

/**
 * Zips every regular file under `sourceDir` into `zipFile` with paths relative to
 * `sourceDir`, `/` separators, sorted names and a fixed timestamp. Creates the parent
 * folder of `zipFile` if needed. Returns the entry names written, in archive order.
 */
export declare function zipDirectory(sourceDir: string, zipFile: string): string[];
