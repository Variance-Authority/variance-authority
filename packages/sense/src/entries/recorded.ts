/**
 * `@variance-authority/sense/recorded` — what recorded runs reported: attempts,
 * checks, durations, failures and traces.
 */

// compass: variance-authority.reach

export { passedAt, type PassedAt } from '../passed-at.js';
export {
  UNREPORTED, failedAttempt, recordedAttempts, recordedEnds, retriedIn, unpassedAttempt, type RanBothWays,
  type RecordedAttempts, type RecordedEnds, type RetriedCase,
} from '../recorded-attempts.js';
export {
  recordedCaseNames, recordedNames, type RecordedCaseName, type RecordedCaseNames,
} from '../recorded-case-names.js';
export { recordedChecks, type RecordedChecks } from '../recorded-checks.js';
export {
  fileCases, fileTimes, machinesBeside, machinesIn, recordedDurations, recordedPaths, recordedTimes,
  type MachineDurations, type MachinesBeside, type RecordedCaseDurations, type RecordedDurations, type TimedTestCase,
  type TimedTestFile,
} from '../recorded-durations.js';
export { recordedFailures, type RecordedFailure } from '../recorded-failures.js';
export { recordedSince, type RecordedSince } from '../recorded-since.js';
export type { DurationScope, ScopeCounts } from '../recorded-scope.js';
export {
  recordedTrace, type RecordedTrace, type TracedCase, type TracedFile, type TracedPhase,
} from '../recorded-trace.js';
