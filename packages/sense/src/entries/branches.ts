/**
 * `@variance-authority/sense/branches` — what landed on the mainline, and what other
 * branches have not merged yet.
 */

// compass: variance-authority.reach

export {
  landedChanges, unheldBy, type LandedChanges, type LandedCut, type LandedRegion, type LandedRemoval,
  type LandedUnpaired,
} from '../landed-changes.js';
export {
  holdsCommit, unmergedChanges, unmergedWork, type ActiveWindow, type PlannedPlace, type UnmergedChange,
  type UnmergedChanges, type UnmergedWork,
} from '../unmerged-changes.js';
export type { BranchPlace, Sharing, UnmergedPlace } from '../unmerged-sharing.js';
