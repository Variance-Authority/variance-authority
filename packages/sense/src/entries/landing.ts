/**
 * `@variance-authority/sense/landing` — landing shards into one record: combining
 * them, laying a run over what stood, restating the result, and
 * naming the commits it holds.
 */

// compass: variance-authority.reach

export { deriveModules } from '../test-selection/captured-modules.js';
export {
  landCases, textsOf, type CaseLanding, type LaidRun, type LandedShard, type ModuleTexts,
} from '../test-selection/case-landing.js';
export { collectedRecord } from '../test-selection/collected-record.js';
export { commitRunsAfter, writeCommitRuns } from '../test-selection/commit-runs.js';
export { heldCommitRuns } from '../test-selection/commit-runs-read.js';
export { landedCoverage, recordedRun, type RecordedRun } from '../test-selection/fold-landing.js';
export { landRun } from '../test-selection/landing.js';
export { foreignProbes, layeredCoverage } from '../test-selection/format-layer.js';
export { combineRecords } from '../test-selection/record-combine.js';
export { restateRecord } from '../test-selection/record-restate.js';
export type { FilePhases } from '../test-selection/reported-time.js';
export { runsAsBefore, type RunsAsBefore } from '../test-selection/runs-as-before.js';
