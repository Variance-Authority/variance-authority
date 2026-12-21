/**
 * `@variance-authority/sense/record-upkeep` — what keeps a record directory in order
 * between runs: the writers' lock, pruning, and what has landed since.
 */

// compass: variance-authority.reach

export { IndexLock, busyIndex, withIndexLock } from '../test-selection/index-lock.js';
export { jestCacheDirectory } from '../test-selection/jest-cache-directory.js';
export { ago, whatLanded, type WhatLanded } from '../test-selection/landings.js';
export {
  PRUNE_EVERY_MS, PRUNE_REASONS, STORY_AGE_MS, UNMARKED_AGE_MS, applyPrune, bytesUnder, counted, machineOwners, mib,
  planPrune, pruneSelection, pruneWhenDue, prunedLine, type KeptEntry, type PruneEntry, type PruneOwners,
  type PrunePlan, type PruneReason, type Pruned, type UnremovedEntry,
} from '../test-selection/prune.js';
