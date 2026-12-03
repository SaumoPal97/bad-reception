// Popup entry: builds the Popup_Page in the `main` root and starts the Popup_Controller
// over the real Platform. Chrome is reached only through `chromePlatform()`
// (Requirement 20.5, 22.3). popup.html loads this script with `defer`, so the DOM is
// parsed when it runs.
import { chromePlatform } from '../platform';
import { startController, type PageEnv } from './controller';
import { buildPage } from './page';
import { TRY_IT_URL } from './try-it';

/** The media query for the reduced-motion preference. */
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** The reduced-motion query list, or null where `matchMedia` is unavailable or throws. */
function reducedMotionQuery(): MediaQueryList | null {
  try {
    if (typeof window.matchMedia !== 'function') return null;
    return window.matchMedia(REDUCED_MOTION_QUERY);
  } catch {
    return null;
  }
}

/** Builds the page and starts the controller; does nothing when the root is missing. */
function main(): void {
  const root = document.querySelector('main');
  if (root === null) return;

  const page = buildPage(root, TRY_IT_URL);
  const motion = reducedMotionQuery();

  const env: PageEnv = {
    setInterval: (cb, ms) => window.setInterval(cb, ms),
    clearInterval: (handle) => window.clearInterval(handle),
    prefersReducedMotion: () => motion?.matches === true,
    onReducedMotionChange: (listener) => {
      if (motion === null) return () => undefined;
      const onChange = (): void => listener();
      motion.addEventListener('change', onChange);
      return () => motion.removeEventListener('change', onChange);
    },
    page,
  };

  startController(chromePlatform(), env);
}

try {
  main();
} catch {
  // The popup raises no uncaught error (Requirement 19.5).
}
