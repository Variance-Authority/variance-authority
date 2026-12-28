/**
 * `@variance-authority/sense/commit-runs` — which commits a record holds a run of,
 * read from beside the record. `sense/landing` writes them.
 */

// compass: variance-authority.reach

export { commitRunsFile, localRecordOf, namedCommits, readCommitRuns } from '../test-selection/commit-runs-read.js';
export { ranOverGoneText, readableRecord, refreshViews } from '../test-selection/local-view.js';
export { recordRead } from '../test-selection/local-view-read.js';
export { localEntries, type LocalEntries } from '../test-selection/local-entries.js';
export type { Obligation } from '../native-record.js';
export { commitRunsIn } from '../test-selection/commit-runs-text.js';
export type { CommitRuns, RecordedTests, StandingEntry } from '../test-selection/commit-runs.js';
