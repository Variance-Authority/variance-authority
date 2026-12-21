/**
 * `@variance-authority/sense/coverage-count` — coverage counted: by kind, distance,
 * owner, fan-in and what was earned.
 */

// compass: variance-authority.reach.crossings

export {
  countCoverage, countCoverageByFile, coverageChange, textAsks, type CountedSuite, type CoverageCount,
  type FileChange, type KindOverlap, type RegionRun, type RegionTally, type RegionText, type RunOver,
  type SuiteChange, type SuiteCount,
} from '../test-selection/coverage-count.js';
export {
  coverageAtDistance, testHops, type CoverageAtDistance, type TestHops,
} from '../test-selection/coverage-distance.js';
export { earnedCoverage, type EarnedCount, type EarnedCoverage } from '../test-selection/coverage-earned.js';
export { coverageFanIn, type FanIn, type FanInFile, type FanInKind } from '../test-selection/coverage-fan-in.js';
export {
  askCoverageFile, isTestCoverageFile, openCoverageFile, recordedCommit, type CoverageFile,
} from '../test-selection/coverage-file.js';
export { NEAR_HOPS, coverageByOwner, withoutTests, type OwnedFile } from '../test-selection/coverage-owner.js';
