/**
 * `@variance-authority/sense/cases` — the case index of a record: each case's rows,
 * times, attempts, eyes and motion, and the sections unpacked for a reader without
 * zstd.
 */

// compass: variance-authority.reach

export type { NativeCombinedRecord as CombinedRecord, NativeCombinedShard as CombinedShard } from '../native-record.js';
export { attemptsKept } from '../test-selection/attempts-kept.js';
export type { RecordedAttempt } from '../test-selection/attempts-record.js';
export { followRows, followRowsIn, standingAt } from '../test-selection/case-cuts.js';
export { casesCutApart, type IndexedCut } from '../test-selection/case-index-cut.js';
export { casesRan, lastCaseRunOf, type LastCaseRun } from '../test-selection/case-last-run.js';
export {
  caseMotion, regionAddresses, type CaseMotion, type CaseMotionOptions, type MismatchedRow, type MovedRegion, type RegionMotion,
  type RegionMotionKind, type TestFileMotion, type UnmeasuredRegion, type UnplacedRow,
} from '../test-selection/case-motion.js';
export {
  caseIndexOf, caseSectionsAt, caseSectionsOf, keepsCases, keepsEyes, recordOfCases, recordStorageAt,
  recordedAttemptsAt, recordedCases, recordedEyesAt, recordedEyesOf, sharedRecord, withCaseSections, withoutCoverage,
  type CaseSections, type RecordStorage,
} from '../test-selection/case-record.js';
export { aroundText } from '../test-selection/case-times.js';
export type { EyesSection, RecordedEyes } from '../test-selection/eyes-record.js';
export { rawRecord } from '../test-selection/raw-record.js';
