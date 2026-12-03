/** The result of reading REPO_URL from the text of src/demo/links.ts. */
export type RepoRead = { readonly ok: true; readonly value: string } | { readonly ok: false };

/**
 * Reads REPO_URL from the text of src/demo/links.ts: `{ ok: true, value }` for exactly
 * one line `export const REPO_URL = '<value>';` (single or double quotes, no escapes),
 * else `{ ok: false }`. Never throws.
 */
export function readRepoUrl(source: string | Uint8Array): RepoRead;

/**
 * Whether a string is a valid REPO_URL, by the same rule as `isRepoUrl` in
 * src/demo/links.ts: "" or `https://github.com/<owner>/<repo>`. Never throws.
 */
export function isValidRepoUrl(url: string): boolean;

/**
 * Checks a built try-it page folder and returns one line per problem, or an empty list
 * when it passes. Never throws.
 */
export function checkDemo(
  dir: string,
  repo: { readonly ok: boolean; readonly value?: string },
): string[];
