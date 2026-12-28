/** Reading the runs record beside a coverage record, without what lands one. */

// compass: variance-authority.reach

import { readFile } from 'node:fs/promises';
import { commitRunsIn } from './commit-runs-text.js';
import type { CommitRuns } from './commit-runs.js';

/** Where the last run of each test over uncommitted edits is kept: beside the commits' record at `coverageFile`. */
export function localRecordOf(coverageFile: string): string {
  const stem = coverageFile.endsWith('.bin') ? coverageFile.slice(0, -'.bin'.length) : coverageFile;
  return `${stem}.local.bin`;
}

/** Where the runs recorded into the snapshot at `coverageFile` are listed. */
export function commitRunsFile(coverageFile: string): string {
  const stem = coverageFile.endsWith('.bin') ? coverageFile.slice(0, -'.bin'.length) : coverageFile;
  return `${stem}.runs.json`;
}

/**
 * The runs recorded into the snapshot at `coverageFile`, or `undefined` when no
 * run has listed itself: when there is no file at all.
 *
 * A record that is there and cannot be read throws, naming the file, and so
 * does one {@link commitRunsIn} refuses: it says where each test last ran, and a
 * reader that took it for *no record* would place every test at the journal's
 * commit, which can skip a test that should run. Each caller says what the
 * record was for and what to do. A writer need not refuse: {@link heldCommitRuns}
 * lets it write a record that says less, and says so.
 */
export async function readCommitRuns(coverageFile: string): Promise<CommitRuns | undefined> {
  const file = commitRunsFile(coverageFile);
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new Error(`the runs record at ${file} could not be read: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
  return commitRunsIn(text, `the runs record at ${file}`);
}

/**
 * The commits a selection reads from the record at `coverageFile`: where it was
 * recorded, where its runs started, and where each test stands. A clone that
 * lacks one cannot diff from it. Undefined when no runs record beside it names
 * where it was recorded.
 */
export async function namedCommits(coverageFile: string): Promise<readonly string[] | undefined> {
  const runs = await readCommitRuns(coverageFile);
  if (runs?.commit === undefined) return undefined;
  const all = [runs.commit, runs.over, ...(runs.standing ?? []).map((entry) => entry.commit)];
  return [...new Set(all.filter((commit): commit is string => commit !== undefined))];
}
