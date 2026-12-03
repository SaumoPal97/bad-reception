export {
  DEFAULT_CONFIG,
  createConfig,
  validateConfig,
  type ConfigValidation,
  type EngineConfig,
} from './config';
export {
  FRESH_SIGNAL,
  MAX_ELAPSED_MS,
  SIGNAL_MAX,
  SIGNAL_MIN,
  sanitiseContext,
  sanitiseElapsedMs,
  sanitiseSignal,
  type ViewingContext,
} from './sanitise';
export { advanceSignal, type AdvanceInput } from './signal';
export {
  abandonFocusSession,
  completeFocusSession,
  startFocusSession,
  type FocusResult,
  type FocusSession,
} from './focus';
export {
  FIRST_BURST_MS,
  MIN_BURST_MS,
  newVisit,
  useAntenna,
  type AntennaState,
  type AntennaUse,
} from './antenna';
export { STAGE_THRESHOLDS, stageForSignal, type Stage } from '../content/shared/stages';
