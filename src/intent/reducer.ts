import { classify, UNTRACKED, type Classification } from './classify';
import { pageKey } from './url';

/**
 * What one tab is showing, as the Reducer sees it. Plain data (strings, `null` and a
 * plain Classification object), so a caller can copy it or store it.
 */
export interface TabState {
  /** The Page_Key of the current page, a sentinel for a malformed page, or null for none. */
  readonly currentKey: string | null;
  /** The current page's URL exactly as it was reported, or null for none. */
  readonly currentUrl: string | null;
  /** The Classification of the current page. */
  readonly classification: Classification;
}

/** The Tab_State of a new Visit: no current page, untracked. Frozen. */
export const initialTabState: TabState = Object.freeze({
  currentKey: null,
  currentUrl: null,
  classification: UNTRACKED,
});

/**
 * Prefix for the key of a string that has no Page_Key. A real Page_Key starts with a
 * URL scheme, which always begins with an ASCII letter, so a key starting with `!`
 * can never equal one.
 */
const MALFORMED_KEY_PREFIX = '!malformed:';

/** The Page_Key of a reported string, or the malformed-page sentinel when it has none. */
function keyFor(reportedUrl: string): string {
  return pageKey(reportedUrl) ?? `${MALFORMED_KEY_PREFIX}${reportedUrl}`;
}

/** The new state for a page that could not be keyed or classified. */
function untrackedState(reportedUrl: string): TabState {
  const currentUrl = typeof reportedUrl === 'string' ? reportedUrl : null;
  return {
    currentKey: `${MALFORMED_KEY_PREFIX}${currentUrl ?? ''}`,
    currentUrl,
    classification: UNTRACKED,
  };
}

/** The reducer algorithm, without the no-throw guard. */
function reduceTabUnguarded(state: TabState, reportedUrl: string): TabState {
  const key = keyFor(reportedUrl);
  if (key === state.currentKey) return state;
  if (key.startsWith(MALFORMED_KEY_PREFIX)) {
    return { currentKey: key, currentUrl: reportedUrl, classification: UNTRACKED };
  }
  return {
    currentKey: key,
    currentUrl: reportedUrl,
    classification: classify(reportedUrl, state.currentUrl),
  };
}

/**
 * Feeds a URL the tab has navigated to into its Tab_State.
 *
 * Invariants: pure, reading only its arguments, and never throws for any state it
 * produced and any string. It never changes `state`, which may be frozen or a
 * structured clone. When the reported URL's Page_Key equals `state.currentKey` (the
 * same page reported again, perhaps with another fragment), it returns `state` itself.
 * Otherwise it returns a new object whose `currentUrl` is the reported string and whose
 * `currentKey` is its Page_Key. The new Classification equals
 * `classify(reportedUrl, state.currentUrl)`, so a new Visit is classified with no
 * Previous_Page. A string with no Page_Key (empty or not parseable by `URL`) is
 * recorded with a sentinel key that never equals a real Page_Key and the `UNTRACKED`
 * Classification. The result holds only strings, `null` and plain objects.
 */
export function reduceTab(state: TabState, reportedUrl: string): TabState {
  try {
    return reduceTabUnguarded(state, reportedUrl);
  } catch {
    return untrackedState(reportedUrl);
  }
}
