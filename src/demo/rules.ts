/**
 * The try-it page's Rule_Texts: the four How_It_Works sentences built from an engine
 * configuration, the decay note shown next to the Decay_Button, and the three fixed
 * How_It_Works sentences.
 *
 * Pure and total. Reads no DOM, clock or storage.
 */

import type { EngineConfig } from '../engine';

/**
 * A finite number in plain base-10 digits with no exponent and no trailing zeros.
 *
 * Invariants: pure and total over finite numbers; expands the shortest round-trip form
 * (`String(n)`) when it uses an exponent, so 1e21 gives "1000000000000000000000" and
 * 1.5e-7 gives "0.00000015"; the result matches /^-?\d+(\.\d*[1-9])?$/; Number(result)
 * equals n; -0 gives "0"; a non-finite input gives "0".
 */
export function decimalText(n: number): string {
  if (!Number.isFinite(n) || n === 0) {
    return '0';
  }
  const text = String(n);
  const e = text.indexOf('e');
  if (e === -1) {
    return text;
  }
  const negative = text.startsWith('-');
  const mantissa = text.slice(negative ? 1 : 0, e);
  const exponent = Number(text.slice(e + 1));
  const point = mantissa.indexOf('.');
  const digits = point === -1 ? mantissa : mantissa.slice(0, point) + mantissa.slice(point + 1);
  const newPoint = (point === -1 ? mantissa.length : point) + exponent;
  let plain: string;
  if (newPoint <= 0) {
    plain = `0.${'0'.repeat(-newPoint)}${digits}`;
  } else if (newPoint >= digits.length) {
    plain = digits + '0'.repeat(newPoint - digits.length);
  } else {
    plain = `${digits.slice(0, newPoint)}.${digits.slice(newPoint)}`;
  }
  return negative ? `-${plain}` : plain;
}

/**
 * A count of signal points: "1 point" exactly when n is 1, else "N points".
 *
 * Invariants: pure and total; the number is written with decimalText.
 */
function pointsText(n: number): string {
  return `${decimalText(n)} ${n === 1 ? 'point' : 'points'}`;
}

/**
 * The four Rule_Texts, in order: passive, intentional, away, focus.
 *
 * Invariants: pure and total for every valid configuration; each number is written
 * with decimalText; rule 0 holds passiveDrainPerMinute, rule 1
 * intentionalDrainPerMinute, rule 2 awayRefillPerMinute, rule 3 focusSessionMinutes and
 * focusBonus; a count of points is singular ("point") exactly when it is 1; with
 * DEFAULT_CONFIG the four sentences are exactly those written in the design.
 */
export function ruleTexts(config: EngineConfig): readonly [string, string, string, string] {
  const passive = pointsText(config.passiveDrainPerMinute);
  const intentional = pointsText(config.intentionalDrainPerMinute);
  const away = pointsText(config.awayRefillPerMinute);
  const minutes = decimalText(config.focusSessionMinutes);
  const bonus = pointsText(config.focusBonus);
  return [
    'Scrolling a feed, watching YouTube Shorts, letting autoplay pick the next video or ' +
      `browsing the YouTube home feed drains the signal by ${passive} a minute.`,
    'Watching a YouTube video you reached from search, a direct link or a subscription ' +
      `drains it by ${intentional} a minute.`,
    `While no tracked site is in the active tab, the signal refills by ${away} a minute.`,
    `Completing a ${minutes}-minute focus session adds ${bonus} once, on completion. ` +
      'An abandoned session adds nothing.',
  ];
}

/**
 * The note shown next to the Decay_Button:
 * "“Watch it decay” runs in demo mode: time runs N times faster.", N = demoMultiplier.
 *
 * Invariants: pure and total; N is written with decimalText.
 */
export function decayNote(config: EngineConfig): string {
  const multiplier = decimalText(config.demoMultiplier);
  return `\u201CWatch it decay\u201D runs in demo mode: time runs ${multiplier} times faster.`;
}

/**
 * The three fixed How_It_Works sentences (Requirement 4.5), in page order: one shared
 * signal from 0 to 100, at 0 the site is off the air and blocked until signal returns
 * (this page only shows the effect), and nothing is sent anywhere.
 *
 * Invariants: frozen; exactly the sentences written in the design and in `index.html`.
 */
export const HOW_IT_WORKS_FACTS: readonly [string, string, string] = Object.freeze([
  'The signal is one number from 0 to 100, shared by YouTube, x.com and instagram.com.',
  'At 0 the site is off the air and blocked until signal returns, but you can always ' +
    'close or leave the tab. This page only shows the effect and blocks nothing.',
  'This page and the extension send nothing anywhere. There are no accounts and no analytics.',
] as const);
