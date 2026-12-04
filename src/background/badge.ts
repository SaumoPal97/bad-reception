/**
 * The Toolbar_Badge: the signal shown on the extension's toolbar icon (extension-shell
 * Requirement 20). Pure: no Chrome API, DOM, timer, clock or storage. The service worker
 * computes the badge from the state it has just written and passes it to the action
 * adapter.
 *
 * The number uses the popup's own display rule (`displayedSignal`) and stage names, so the
 * badge, the popup's meter and its text always agree.
 */

import { stageForSignal, type Stage, type StoredState } from '../engine';
import { displayedSignal, stageName } from '../popup/text';

/** What the toolbar icon shows: badge text, badge background colour and icon title. */
export interface Badge {
  readonly text: string;
  readonly colour: string;
  readonly title: string;
}

/** The badge text at signal exactly 0, when the set is off the air. */
export const BADGE_OFF_TEXT = 'OFF';

/**
 * The badge background colour for each stage, as `#rrggbb`.
 *
 * Stages 0 to 2 are phosphor green, 3 and 4 amber, and 5 a dark red-brown. Each is dark
 * enough for Chrome's white badge text (contrast at least 4.5:1) and none is a
 * Saturated_Red: the red-brown #5e2c22 has an HSL saturation of about 0.47, below 0.6.
 *
 * Invariants: frozen; one entry per stage; every value is `#` and six lowercase hex digits.
 */
export const BADGE_COLOURS: Readonly<Record<Stage, string>> = Object.freeze({
  0: '#1f7a3a',
  1: '#1f7a3a',
  2: '#1f7a3a',
  3: '#9a6200',
  4: '#9a6200',
  5: '#5e2c22',
});

/**
 * The Toolbar_Badge for a settled Stored_State.
 *
 * Invariants:
 * - pure and never throws for a valid Stored_State; reads only `state.signal`;
 * - N is `displayedSignal(state.signal)`, the whole number the popup shows: 0 only at
 *   exactly 0, 1 above 0 and below 1, otherwise rounded down;
 * - `text` is "OFF" exactly when N is 0, otherwise `String(N)` (1 to 3 characters,
 *   "100" at full signal);
 * - `colour` is `BADGE_COLOURS[stageForSignal(N)]`, so it depends only on the stage;
 * - `title` is "Bad Reception: signal N of 100, <Stage_Name>", with the same N.
 */
export function badgeFor(state: StoredState): Badge {
  const shown = displayedSignal(state.signal);
  const stage = stageForSignal(shown);
  return {
    text: shown === 0 ? BADGE_OFF_TEXT : String(shown),
    colour: BADGE_COLOURS[stage],
    title: `Bad Reception: signal ${String(shown)} of 100, ${stageName(stage)}`,
  };
}
