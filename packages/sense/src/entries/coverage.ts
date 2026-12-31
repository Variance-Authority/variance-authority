/**
 * `@variance-authority/sense/coverage` — the test coverage snapshot: its model, its
 * file, and how two readings of it diverge.
 */

// compass: variance-authority.reach

export {
  askCoverageFile, isTestCoverageFile, openCoverageFile, type CoverageFile,
} from '../test-selection/coverage-file.js';
export { sourceCut } from '../test-selection/coverage-rows.js';
export { readTestCoverage, writeTestCoverage } from '../test-selection/coverage-snapshot.js';
export type {
  CoverageBlock, CoverageModule, CoveragePrecondition, CoverageTest, TestCoverage, WrittenLines,
} from '../test-selection/coverage.js';
export type { CodeExtent, DeviationOptions, TestDeviation, VariationDeviation } from '../test-selection/deviation.js';
export {
  journeyDivergences, type JourneyDivergence, type JourneyDivergenceOptions, type JourneyRegion,
} from '../test-selection/divergence.js';
export { decodeTestCoverage, encodeTestCoverage } from '../test-selection/format.js';
export { testsByCompletion } from '../test-selection/lookup.js';
export { recordBase } from '../test-selection/record-base.js';
export { recordedCommit, recordMadeAt } from '../test-selection/record-commit.js';
export { recordDigestAt } from '../test-selection/record-digest.js';
export { formatProbeNote, recordedProbeRecipe } from '../test-selection/reading-lines.js';
export type { ProbeCutGap } from '../native-reading-lines.js';
