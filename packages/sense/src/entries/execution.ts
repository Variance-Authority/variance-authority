/**
 * `@variance-authority/sense/execution` — the execution index: which test entered
 * which region, and what a region's state is.
 */

// compass: variance-authority.reach

export {
  EXECUTION_FORMAT, decodeExecutionIndex, decodeExecutionTests, encodeExecutionIndex, isEncodedExecutionIndex,
} from '../test-selection/execution-format.js';
export { limitAcross, type StringTable } from '../test-selection/execution-set-columns.js';
export { encodeAsSetExecutionIndex, journeyGaps, type JourneyGaps } from '../test-selection/execution-set-format.js';
export { findModules, sharedPreconditions, testsGovernedBy } from '../test-selection/lookup.js';
export { overwrittenIn, overwrittenOn, type OverwrittenOn } from '../test-selection/overwritten.js';
export {
  joinedRecord, outermostOf, reachOf, regionRecord, stateOf, type RangeState, type Reach, type ReachRecord,
  type ReachedRegion,
} from '../test-selection/range-state.js';
export {
  coveringTests, coveringTestsInFile, ranWhileLoading, stoppedBefore, type CoveringOptions, type CoveringTest,
  type ExecutionBlock, type ExecutionCrossing, type ExecutionIndex, type ExecutionModule, type ExecutionTest,
  type SourceTestRange,
} from '../test-selection/reverse.js';
export {
  blocksOfTarget, functionsUnder, lineGrain, marksLoadTime, regionsUnder, type SourceTestTarget,
} from '../test-selection/source-target.js';
export { anyStopped } from '../test-selection/stopped.js';
export { unenteredSaid, whyUnentered, type Unentered, type UnenteredSaid } from '../test-selection/unentered.js';
export { NO_LINE } from '../test-selection/written-lines.js';
