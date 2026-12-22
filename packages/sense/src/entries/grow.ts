/**
 * `@variance-authority/sense/grow` — whether a new case closes the gap it was written
 * for.
 */

// compass: variance-authority.reach

export {
  enteredBy, growCallers, growCloses, type CaseEnds, type CaseOver, type ClaimedCase, type GrowBase, type GrowCallers,
  type GrowClaim, type GrowRejection, type GrowUnbased, type GrowUnplaced, type GrowVerdict,
} from '../test-selection/grow-closes.js';
export {
  readGrowValues, storySnapshotDigest, type CaseName, type FunctionStates, type FunctionValues,
} from '../test-selection/grow-values-read.js';
export { claimsOf } from '../test-selection/grow-values-parts.js';
export type { PartsClaim, UnneededParts } from '../test-selection/grow-values-parts.js';
