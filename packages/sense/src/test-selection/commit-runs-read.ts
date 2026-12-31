/** Reading the runs record beside a coverage record, without what lands one. */

// compass: variance-authority.reach

import { readFile } from 'node:fs/promises';
import { commitRunsIn } from './commit-runs-text.js';
import type { CommitRuns } from './commit-runs.js';
import { recordDigestAt } from './record-digest.js';

const LOCAL = '.local.bin';

/** Where the last run of each test over uncommitted edits is kept: beside the commits' record at `coverageFile`. */
export function localRecordOf(coverageFile: string): string {
  const stem = coverageFile.endsWith('.bin') ? coverageFile.slice(0, -'.bin'.length) : coverageFile;
  return `${stem}${LOCAL}`;
}

/** Where the runs recorded into the snapshot at `coverageFile` are listed. */
export function commitRunsFile(coverageFile: string): string {
  const stem = coverageFile.endsWith('.bin') ? coverageFile.slice(0, -'.bin'.length) : coverageFile;
  return `${stem}.runs.json`;
}

/**
 * The runs recorded into the snapshot at `coverageFile`, or `undefined` when no
 * run has listed itself.
 *
 * A file that cannot be read throws, naming it: taken for *no record*, it could
 * skip a test that should run. A writer uses {@link heldCommitRuns}, which goes on.
 *
 * Beside a local record, runs that name another snapshot than `over`, the
 * file's own by default, or none, are of a write that never finished, and are no runs.
 */
export async function readCommitRuns(coverageFile: string, over?: string): Promise<CommitRuns | undefined> {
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
  const runs = commitRunsIn(text, `the runs record at ${file}`);
  if (!coverageFile.endsWith(LOCAL)) return runs;
  return runs.snapshot !== undefined && runs.snapshot === (over ?? digestAt(coverageFile)) ? runs : undefined;
}

function digestAt(file: string): string | undefined {
  try {
    return recordDigestAt(file);
  } catch {
    return undefined;
  }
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

/**
 * The record a writer lays its run over: {@link readCommitRuns}, except that a
 * record this cannot read is no record to carry forward. The writer then
 * writes a fresh one, which places no test it did not run, and `warn` is told
 * so, naming the file. Refusing would leave the same fresh record to be
 * written by hand, after deleting this one, and would fail every run until then.
 */
export async function heldCommitRuns(
  coverageFile: string,
  warn: (line: string) => void = (line) => console.warn(`variance-authority: ${line}`),
  over?: string,
): Promise<CommitRuns | undefined> {
  try {
    return await readCommitRuns(coverageFile, over);
  } catch (error) {
    warn(
      `${error instanceof Error ? error.message : String(error)}; this run writes it afresh, so it says ` +
        'where each test last ran only as an assumption until the runs at one commit together observe every test.',
    );
    return undefined;
  }
}
