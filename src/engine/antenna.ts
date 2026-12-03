export const FIRST_BURST_MS = 20000;
export const MIN_BURST_MS = 100;

/** Upper bound for the use counter, so it cannot grow without limit. */
const MAX_USES = 64;

export interface AntennaState {
  readonly usesThisVisit: number;
}

export interface AntennaUse {
  readonly state: AntennaState;
  readonly burstMs: number;
}

/**
 * Starts a new visit.
 *
 * Invariants: pure and never throws; returns a state with zero uses, so the
 * next use gives FIRST_BURST_MS.
 */
export function newVisit(): AntennaState {
  return { usesThisVisit: 0 };
}

/**
 * Uses the antenna once.
 *
 * Invariants: pure and never throws; does not change the state passed in and
 * returns the next state; takes and returns no signal, so it cannot change
 * the signal; the burst is FIRST_BURST_MS halved once per earlier use in the
 * visit, or 0 once that would be below MIN_BURST_MS, and every later burst is
 * then 0; the burst is never negative or NaN; an invalid use count is treated
 * as 0 and the count is capped.
 */
export function useAntenna(state: AntennaState): AntennaUse {
  const raw = state.usesThisVisit;
  const uses = Number.isFinite(raw) ? Math.min(MAX_USES, Math.max(0, Math.floor(raw))) : 0;
  const burst = FIRST_BURST_MS / 2 ** uses;
  return {
    state: { usesThisVisit: Math.min(MAX_USES, uses + 1) },
    burstMs: burst < MIN_BURST_MS ? 0 : burst,
  };
}
