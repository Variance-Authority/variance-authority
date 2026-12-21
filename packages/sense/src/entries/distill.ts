/**
 * `@variance-authority/sense/distill` — what a test file loads and never enters.
 */

// compass: variance-authority.reach

export type {
  NativeDistillCause, NativeDistillFile, NativeDistillRegion, NativeDistillScope,
} from '../native-distill.js';
export { rankDistillCauses, readDistillRecords, type DistillRecords } from '../test-selection/distill-native.js';
export { timeBeforeCases } from '../test-selection/file-cost.js';
