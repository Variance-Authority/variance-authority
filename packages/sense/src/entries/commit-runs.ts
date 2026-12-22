/**
 * `@variance-authority/sense/commit-runs` — which commits a record holds a run of,
 * read from beside the record. `sense/landing` writes them.
 */

// compass: variance-authority.reach

export { commitRunsFile, namedCommits, readCommitRuns } from '../test-selection/commit-runs-read.js';
export { commitRunsIn } from '../test-selection/commit-runs-text.js';
export type { CommitRuns, RecordedTests, StandingEntry } from '../test-selection/commit-runs.js';
