/**
 * The repository's address, or "" while it has none. The only copy in src/demo/
 * (Requirement 5.8).
 *
 * Invariants: `isRepoUrl(REPO_URL)` is true, so it is either "" or
 * `https://github.com/<owner>/<repo>` with no trailing slash, query or fragment
 * (Requirement 5.1). `TRY_IT_URL` in `src/popup/try-it.ts` equals `pagesUrlFor(REPO_URL)`
 * (Requirement 5.2). The Demo_Build reads this line as text, so it stays a single
 * `export const REPO_URL: string = '…';` line. The `string` annotation keeps the type
 * wide, so checks such as `REPO_URL !== ''` stay meaningful once the address is set.
 */
export const REPO_URL: string = 'https://github.com/SaumoPal97/bad-reception';

/** The fixed start of every non-empty REPO_URL. */
const REPO_PREFIX = 'https://github.com/';

/** Letters and digits, with single hyphens only between them. */
const OWNER_PATTERN = /^[A-Za-z0-9](?:-?[A-Za-z0-9])*$/;

/** Letters, digits, `.`, `_` and `-`. */
const REPO_PATTERN = /^[A-Za-z0-9._-]+$/;

const OWNER_MAX = 39;
const REPO_MAX = 100;

/** The owner and repository of a valid non-empty REPO_URL, or null. */
function repoParts(url: string): { readonly owner: string; readonly repo: string } | null {
  if (!url.startsWith(REPO_PREFIX)) {
    return null;
  }
  const parts = url.slice(REPO_PREFIX.length).split('/');
  if (parts.length !== 2) {
    return null;
  }
  const [owner = '', repo = ''] = parts;
  if (owner.length > OWNER_MAX || !OWNER_PATTERN.test(owner)) {
    return null;
  }
  if (repo.length > REPO_MAX || !REPO_PATTERN.test(repo) || repo === '.' || repo === '..') {
    return null;
  }
  if (repo.toLowerCase() === `${owner.toLowerCase()}.github.io`) {
    return null;
  }
  return { owner, repo };
}

/**
 * Whether a string is a valid REPO_URL.
 *
 * Invariants: pure and total; true exactly for the empty string and for
 * `https://github.com/<owner>/<repo>` (scheme and host written exactly so) where owner
 * is 1 to 39 characters of letters, digits and single inner hyphens, repo is 1 to 100
 * characters of letters, digits, `.`, `_` and `-` that is not `.` or `..` and is not
 * `<owner>.github.io` (any case), with no trailing slash, query or fragment.
 */
export function isRepoUrl(url: string): boolean {
  return url === '' || repoParts(url) !== null;
}

/**
 * The GitHub Pages address of the try-it page for a REPO_URL.
 *
 * Invariants: pure and total; "" for "" and for any string that is not a valid
 * REPO_URL; otherwise `https://<owner in lower case>.github.io/<repo>/`, with the
 * repository name unchanged.
 */
export function pagesUrlFor(repoUrl: string): string {
  const parts = repoParts(repoUrl);
  if (parts === null) {
    return '';
  }
  return `https://${parts.owner.toLowerCase()}.github.io/${parts.repo}/`;
}
