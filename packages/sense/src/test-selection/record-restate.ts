/**
 * The commit a record was made at, and the record stated at another commit of the same tree.
 *
 * A pull request's run tests its head merged with the record's commit, a merge
 * no ref holds. When the merge queue's commit lands that same tree, what the
 * run observed is what a run at the landed commit would have: the texts are
 * the texts. The record then names the landed commit where it named the
 * merge, so the mainline can hold it at a commit every clone has. The caller
 * proves the trees equal; this rewrites names and nothing it observed.
 */

import { readFile } from 'node:fs/promises';
import { caseSectionsOf, withCaseSections } from './case-record.js';
import { commitRunsFile, readCommitRuns } from './commit-runs-read.js';
import { writeCommitRuns } from './commit-runs.js';
import { RecordWithoutCoverage } from './format-validation.js';
import { decodeTestCoverage, encodeTestCoverage } from './format.js';
import type { TestCoverage } from './coverage.js';
import { askCoverageFile } from './coverage-file.js';
import { writeCoverageBytes } from './record-bytes.js';

/**
 * The commit the record at `coverageFile` was made at: its coverage's, or its
 * last run's for a record of cases without coverage. `undefined` when it names
 * none; a file that cannot be read throws, so neither stands for the other.
 */
export async function recordMadeAt(coverageFile: string): Promise<string | undefined> {
  try {
    return askCoverageFile(coverageFile, (coverage) => coverage.commit);
  } catch (error) {
    if (!(error instanceof RecordWithoutCoverage)) throw error;
  }
  const { last } = caseSectionsOf(await readFile(coverageFile));
  return last === undefined ? undefined : (JSON.parse(Buffer.from(last).toString('utf8')) as { commit?: string }).commit;
}

/**
 * State the record at `coverageFile`, made at `from`, at `to`: its coverage's
 * commit, its last run's, and every commit its runs record names that is
 * `from`. A record made at another commit, or at none, is left as it is, and the
 * answer names where it was made ({@link recordMadeAt}).
 */
export async function restateRecord(coverageFile: string, from: string, to: string): Promise<{ readonly restated: true } | { readonly madeAt: string | undefined }> {
  const madeAt = await recordMadeAt(coverageFile);
  if (madeAt !== from) return { madeAt };
  const bytes = await readFile(coverageFile);
  const sections = caseSectionsOf(bytes);
  const run = sections.last === undefined ? undefined : (JSON.parse(Buffer.from(sections.last).toString('utf8')) as { commit?: string; before?: string });
  let coverage: TestCoverage | undefined;
  try {
    coverage = decodeTestCoverage(bytes);
  } catch (error) {
    if (!(error instanceof RecordWithoutCoverage)) throw error;
  }
  const at = (commit: string): string => (commit === from ? to : commit);

  const last = run === undefined ? undefined : Buffer.from(JSON.stringify({ ...run, ...(run.commit === undefined ? {} : { commit: at(run.commit) }), ...(run.before === undefined ? {} : { before: at(run.before) }) }));
  const record = coverage === undefined ? bytes : encodeTestCoverage({ ...coverage, commit: to });
  await writeCoverageBytes(coverageFile, withCaseSections(record, { ...sections, ...(last === undefined ? {} : { last }) }));
  const runs = await readCommitRuns(coverageFile);
  if (runs !== undefined) {
    await writeCommitRuns(commitRunsFile(coverageFile), {
      ...runs,
      ...(runs.commit === undefined ? {} : { commit: at(runs.commit) }),
      ...(runs.over === undefined ? {} : { over: at(runs.over) }),
      ...(runs.standing === undefined ? {} : { standing: runs.standing.map((entry) => ({ ...entry, commit: at(entry.commit) })) }),
    });
  }
  return { restated: true };
}
