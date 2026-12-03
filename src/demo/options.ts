/**
 * The try-it page's URL options: the Options_Parser and the Options_Formatter.
 *
 * Pure and total. Reads no DOM and no `location`; the entry module passes
 * `location.search` in as a string.
 */

/** Which Devices the page shows: both, only the TV_Set, or only the Phone_Handset. */
export type DisplayMode = 'both' | 'tv' | 'phone';

/**
 * The options read from the URL.
 *
 * Invariants (for values made by `parseOptions`): `signal` is a whole number 0..100 or
 * null, never -0; `mode` is one of the three Display_Modes.
 */
export interface PageOptions {
  readonly signal: number | null;
  readonly calm: boolean;
  readonly mode: DisplayMode;
}

/**
 * The signal the page opens at when the URL gives none.
 *
 * Invariant: 45, a whole number inside stage 2 (Poor).
 */
export const OPENING_SIGNAL = 45;

/**
 * The Signal_Grammar, anchored: an optional sign, then digits with an optional `.` and
 * more digits, or a `.` and one or more digits.
 *
 * Invariants: matches the whole string only; no exponent, hex, `Infinity`, spaces or
 * non-ASCII digits; every match is a string that `Number` reads as a finite number or,
 * for very long digit runs, ±Infinity (never NaN).
 */
export const SIGNAL_GRAMMAR = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

/** Percent-decodes one name or value; a part that fails to decode is used as written. */
function decodePart(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/**
 * Clamps a number to 0..100 and rounds it half up, writing -0 as 0; NaN gives null.
 * Infinities clamp to the nearest end.
 */
function sanitiseOptionSignal(value: number): number | null {
  if (Number.isNaN(value)) {
    return null;
  }
  const clamped = Math.min(100, Math.max(0, value));
  const rounded = Math.floor(clamped + 0.5);
  return rounded === 0 ? 0 : rounded;
}

/**
 * Reads the Page_Options from a Query_String (the Options_Parser).
 *
 * Invariants:
 * - pure and total: never throws for any string, including lone surrogates, malformed
 *   percent escapes and very long digit runs; reads no DOM or `location`;
 * - accepts the string with or without one leading `?`; splits on `&`; each entry's
 *   name is the text before its first `=` and its value the text after it (the empty
 *   string when there is no `=`); name and value are each percent-decoded with
 *   `decodeURIComponent`, and a part that fails to decode is used as written; `+` is not
 *   turned into a space;
 * - for each of `signal`, `calm` and `mode` only the first entry with exactly that name
 *   (case-sensitive) counts; every other name is ignored;
 * - signal: when the first value matches SIGNAL_GRAMMAR, `Number(value)` clamped to
 *   0..100 (an overflow to ±Infinity clamps too) and rounded half up with
 *   `Math.floor(x + 0.5)`, with -0 written as 0; otherwise, or with no entry, null;
 * - calm is true exactly when the first value is `1`;
 * - mode is `tv` or `phone` exactly when the first value is that string, else `both`.
 */
export function parseOptions(query: string): PageOptions {
  const body = query.startsWith('?') ? query.slice(1) : query;
  let signalValue: string | null = null;
  let calmValue: string | null = null;
  let modeValue: string | null = null;

  for (const entry of body.split('&')) {
    const at = entry.indexOf('=');
    const name = decodePart(at === -1 ? entry : entry.slice(0, at));
    const value = at === -1 ? '' : decodePart(entry.slice(at + 1));
    if (name === 'signal' && signalValue === null) {
      signalValue = value;
    } else if (name === 'calm' && calmValue === null) {
      calmValue = value;
    } else if (name === 'mode' && modeValue === null) {
      modeValue = value;
    }
  }

  const signal =
    signalValue !== null && SIGNAL_GRAMMAR.test(signalValue)
      ? sanitiseOptionSignal(Number(signalValue))
      : null;
  const calm = calmValue === '1';
  const mode: DisplayMode = modeValue === 'tv' || modeValue === 'phone' ? modeValue : 'both';
  return { signal, calm, mode };
}

/**
 * Writes Page_Options back as a Query_String (the Options_Formatter).
 *
 * Invariants:
 * - pure and total; entries appear in the order signal, calm, mode, joined by `&`,
 *   after one leading `?`; `signal=N` only when signal is not null (N in base-10
 *   digits), `calm=1` only when calm is true, `mode=tv` or `mode=phone` only when mode
 *   is not `both`; the empty string when there is no entry;
 * - a signal that is not a whole number 0..100 is first sanitised as the parser would
 *   (clamped, rounded half up, NaN as null), so the result always parses back;
 * - parseOptions(formatOptions(o)) equals o for every valid PageOptions.
 */
export function formatOptions(options: PageOptions): string {
  const entries: string[] = [];
  const signal = options.signal === null ? null : sanitiseOptionSignal(options.signal);
  if (signal !== null) {
    entries.push(`signal=${String(signal)}`);
  }
  if (options.calm) {
    entries.push('calm=1');
  }
  if (options.mode === 'tv' || options.mode === 'phone') {
    entries.push(`mode=${options.mode}`);
  }
  return entries.length === 0 ? '' : `?${entries.join('&')}`;
}
