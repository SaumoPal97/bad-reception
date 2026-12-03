import type { Mode } from '../../intent';
import type { ReadingSource } from './reading-source';

/**
 * Which effects a content script shows: `tv` on YouTube, `phone` on the
 * social sites. The same type the intent module puts in a Classification.
 */
export type { Mode };

/**
 * The Effects_Hook: called once per content script with its Mode and the
 * Reading_Source. It may return a cleanup function, which the content script
 * calls once when the extension context is invalidated.
 */
export interface EffectsHook {
  (mode: Mode, source: ReadingSource): (() => void) | void;
}

/**
 * The Effects_Hook for this spec, which does nothing yet. The effects specs
 * replace its body.
 *
 * Invariants: adds no DOM nodes, styles or listeners; calls no method of the
 * source and touches no page, timer, clock or `chrome` API; leaves the host
 * page unchanged; always returns a cleanup function, and calling that cleanup
 * any number of times does nothing.
 */
export const mountEffects: EffectsHook = () => () => {
  // Nothing was mounted, so there is nothing to clean up.
};
