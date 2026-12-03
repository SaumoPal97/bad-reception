/**
 * The try-it page's address (Requirement 13).
 *
 * While this is the empty string the popup shows no Try_It_Link (Requirement 13.2). The
 * try-it-page spec (its task 19) sets it to the published page,
 * `https://saumopal97.github.io/bad-reception/`.
 *
 * Invariants: either `''` or an absolute URL whose scheme is `https:` (Requirement 13.3).
 * It is only ever used as a link's `href`; the popup never fetches it (Requirement 13.4).
 */
export const TRY_IT_URL: string = 'https://saumopal97.github.io/bad-reception/';
