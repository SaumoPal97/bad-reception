/**
 * The Phone_Window plan (device-frame Requirement 13): whether and how the service worker
 * moves an Instagram or X tab into its own phone-sized window. Pure: no Chrome API, DOM,
 * storage, timer or clock, so it runs in Node tests; the worker only applies its answer.
 */

/** The Phone_Window's width in CSS px: a phone, where the sites lay themselves out for one. */
export const PHONE_WINDOW_WIDTH = 430;

/** The least Phone_Window height in CSS px. */
export const PHONE_WINDOW_MIN_HEIGHT = 600;

/** The most Phone_Window height in CSS px. */
export const PHONE_WINDOW_MAX_HEIGHT = 900;

/** The window type the worker moves a tab out of; any other type is left alone. */
export const MOVABLE_WINDOW_TYPE = 'normal';

/** An accepted Phone_Window_Request, as the Message_Validator gives it. */
export interface PhoneWindowRequest {
  readonly tabId: number;
  readonly windowId: number;
  /** The screen's available height the page reported; finite. */
  readonly availHeight: number;
}

/** The window facts the plan needs. */
export interface WindowKind {
  readonly type: string;
}

/** The `chrome.windows.create` call that moves the tab. */
export interface PhoneWindowPlan {
  readonly tabId: number;
  readonly type: 'popup';
  readonly width: number;
  readonly height: number;
  readonly focused: true;
}

/**
 * The Phone_Window's height for a reported available screen height.
 *
 * Invariants: pure and total; the result is a whole number from
 * PHONE_WINDOW_MIN_HEIGHT to PHONE_WINDOW_MAX_HEIGHT; it is the rounded height when
 * that lies in the range and the nearer end otherwise; a value that is not a finite
 * number gives PHONE_WINDOW_MIN_HEIGHT.
 */
export function phoneWindowHeight(availHeight: number): number {
  if (typeof availHeight !== 'number' || !Number.isFinite(availHeight)) {
    return PHONE_WINDOW_MIN_HEIGHT;
  }
  return Math.min(
    PHONE_WINDOW_MAX_HEIGHT,
    Math.max(PHONE_WINDOW_MIN_HEIGHT, Math.round(availHeight)),
  );
}

/**
 * What to do with an accepted Phone_Window_Request, given the sender's window.
 *
 * Invariants: pure and total; returns a plan exactly when `current` is not null and
 * its type is `normal`, so a tab already in a `popup` window (ours, or one the user
 * made wide again), an app, panel or devtools window, or a window that could not be
 * read, is never moved; the plan is `{ tabId, type: 'popup', width: 430, height,
 * focused: true }` with the request's tab id and `phoneWindowHeight(availHeight)`;
 * never mutates its inputs.
 */
export function planPhoneWindow(
  request: PhoneWindowRequest,
  current: WindowKind | null,
): PhoneWindowPlan | null {
  if (current === null || current.type !== MOVABLE_WINDOW_TYPE) return null;
  return {
    tabId: request.tabId,
    type: 'popup',
    width: PHONE_WINDOW_WIDTH,
    height: phoneWindowHeight(request.availHeight),
    focused: true,
  };
}
