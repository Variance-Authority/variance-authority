/**
 * `@variance-authority/sense/cases` — the case index of a record: each case's rows,
 * times, attempts, eyes and motion.
 */

// compass: variance-authority.reach

export { attemptsKept } from '../test-selection/attempts-kept.js';
export type { RecordedAttempt } from '../test-selection/attempts-record.js';
export { followRows, followRowsIn } from '../test-selection/case-cuts.js';
export { casesCutApart, type IndexedCut } from '../test-selection/case-index-cut.js';
export { casesRan, lastCaseRunOf, type LastCaseRun } from '../test-selection/case-last-run.js';
export {
  caseMotion, type CaseMotion, type CaseMotionOptions, type MismatchedRow, type MovedRegion, type RegionMotion,
  type RegionMotionKind, type TestFileMotion,
} from '../test-selection/case-motion.js';
export {
  caseIndexOf, caseSectionsAt, caseSectionsOf, keepsCases, keepsEyes, recordOfCases, recordStorageAt,
  recordedAttemptsAt, recordedCases, recordedEyesAt, recordedEyesOf, sharedRecord, withCaseSections, withoutCoverage,
  type CaseSections, type RecordStorage,
} from '../test-selection/case-record.js';
export { aroundText } from '../test-selection/case-times.js';
export type { EyesSection, RecordedEyes } from '../test-selection/eyes-record.js';
