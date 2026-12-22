/**
 * `@variance-authority/sense/record-upkeep` — what keeps a record directory in order
 * between runs: the writers' lock, pruning, what has landed since, and the machine
 * a run was timed on.
 */

// compass: variance-authority.reach

export { IndexLock, busyIndex, withIndexLock } from '../test-selection/index-lock.js';
export { ago, caseLeftOut, ranInPart, whatLanded, type RanInPart, type WhatLanded } from '../test-selection/landings.js';
export { describeMachine, shardsMachines, type Machine } from '../test-selection/machine.js';
export {
  PRUNE_EVERY_MS, PRUNE_REASONS, STORY_AGE_MS, UNMARKED_AGE_MS, applyPrune, bytesUnder, counted, machineOwners, mib,
  planPrune, pruneSelection, pruneWhenDue, prunedLine, type KeptEntry, type PruneEntry, type PruneOwners,
  type PrunePlan, type PruneReason, type Pruned, type UnremovedEntry,
} from '../test-selection/prune.js';
