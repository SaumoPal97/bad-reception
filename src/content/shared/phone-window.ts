/**
 * Asking for the Phone_Window (device-frame Requirement 13): a phone-mode page in a wide
 * window asks the service worker, once per page load, to move its tab into a phone-sized
 * window, where Instagram and X lay themselves out for a phone.
 *
 * `shouldAskForPhoneWindow` is the pure decision. `askForPhoneWindow` applies it: it reads
 * the stored setting through the storage adapter, repairs it, and sends at most one
 * Phone_Window_Request through the runtime adapter. The page facts come in as an argument
 * (`browserWindowFacts` in page.ts in the browser), so it runs in Node tests. It never
 * touches the page's DOM, never navigates and never reloads.
 */

import { repairState } from '../../engine';
import type { Mode } from '../../intent';
import type { Platform } from '../../platform';
import { HANDSET_SLIM_MAX_WIDTH } from './frame-layout';

/** A page asks only when its window is wider than this, in CSS px: the Slim_Handset's limit. */
export const PHONE_WINDOW_ASK_ABOVE = HANDSET_SLIM_MAX_WIDTH;

/** The storage key holding the Stored_State. */
const STATE_KEY = 'state';

/** What the decision depends on. */
export interface PhoneWindowAsk {
  /** The content script's Mode. */
  readonly mode: Mode;
  /** `window.innerWidth`, in CSS px. */
  readonly innerWidth: number;
  /** True in the tab's top frame. */
  readonly topFrame: boolean;
  /** The stored Phone_Window_Setting. */
  readonly phoneWindow: boolean;
}

/** The few window facts the page reports. */
export interface WindowFacts {
  innerWidth(): number;
  topFrame(): boolean;
  /** `screen.availHeight`, in CSS px. */
  availHeight(): number;
}

/** The Phone_Window_Request. The worker rejects any other field. */
export interface PhoneWindowMessage {
  readonly type: 'phone-window';
  readonly availHeight: number;
}

/**
 * Whether the page should ask for a Phone_Window.
 *
 * Invariants: pure and total; true exactly when `mode` is `phone`, `topFrame` is true,
 * `innerWidth` is a number above PHONE_WINDOW_ASK_ABOVE (600) and `phoneWindow` is true;
 * NaN never counts as above.
 */
export function shouldAskForPhoneWindow(ask: PhoneWindowAsk): boolean {
  return (
    ask.mode === 'phone' &&
    ask.topFrame === true &&
    ask.phoneWindow === true &&
    typeof ask.innerWidth === 'number' &&
    ask.innerWidth > PHONE_WINDOW_ASK_ABOVE
  );
}

/**
 * Reads the setting and, when `shouldAskForPhoneWindow` says so, sends one
 * Phone_Window_Request with the screen's available height.
 *
 * Invariants:
 * - reads `state` once through `platform.storage` and repairs it with `repairState`, so a
 *   missing or junk value counts as the setting on;
 * - sends nothing, or exactly one `{ type: 'phone-window', availHeight }`, with a finite
 *   `availHeight` (0 when the page reports none);
 * - resolves with true exactly when it sent the request; never rejects and never throws:
 *   a failed read, a throwing fact and a failed send all resolve with false or, after a
 *   send, true, and leave the tab where it is;
 * - touches no DOM, timer or `chrome` global itself; the facts and adapters come in.
 */
export async function askForPhoneWindow(
  platform: Platform,
  mode: Mode,
  facts: WindowFacts,
): Promise<boolean> {
  try {
    if (mode !== 'phone' || !facts.topFrame()) return false;
    const stored: unknown = await platform.storage.get(STATE_KEY);
    const { phoneWindow } = repairState(stored, platform.clock.now()).settings;
    const ask: PhoneWindowAsk = {
      mode,
      innerWidth: facts.innerWidth(),
      topFrame: facts.topFrame(),
      phoneWindow,
    };
    if (!shouldAskForPhoneWindow(ask)) return false;
    const height = facts.availHeight();
    const message: PhoneWindowMessage = {
      type: 'phone-window',
      availHeight: Number.isFinite(height) ? height : 0,
    };
    try {
      await platform.runtime.sendMessage(message);
    } catch {
      // The move is a convenience: the page stays where it is.
    }
    return true;
  } catch {
    return false;
  }
}
