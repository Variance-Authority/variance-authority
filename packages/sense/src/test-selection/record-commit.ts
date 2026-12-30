/** The commit a record names: the one a run made it at, and the one its coverage is numbered in. */

// compass: variance-authority.reach

import { caseSectionsAt } from './case-record.js';
import { lastCaseRunOf } from './case-last-run.js';
import { askCoverageFile } from './coverage-file.js';
import { RecordWithoutCoverage } from './format-validation.js';

/** Opening parses the section index and one string; decoding every module to reach it costs most of a second at a repository's scale. */
const coverageCommit = (file: string): string | undefined => askCoverageFile(file, (coverage) => coverage.commit);

/**
 * The commit the record at `file` was made at: its coverage's, or its last
 * run's for a record of cases without coverage. `undefined` when it names none;
 * a record that does not read throws, so neither stands for the other.
 */
export async function recordMadeAt(file: string): Promise<string | undefined> {
  try {
    return coverageCommit(file);
  } catch (error) {
    if (!(error instanceof RecordWithoutCoverage)) throw error;
  }
  const sections = caseSectionsAt(file, ['index', 'last']);
  if (sections.last === undefined) return undefined;
  const run = lastCaseRunOf(sections);
  if (run === undefined) throw new Error('the run it names last does not read');
  return run.commit;
}

/**
 * The commit whose text the coverage in the record at `file` is numbered in.
 *
 * `undefined` for a record that names none, holds no coverage or does not
 * read: the caller places lines in that text or measures a diff from it, and
 * its next move is the same for all three. A record of cases without coverage
 * holds no text to place a line in, so {@link recordMadeAt} is not this answer.
 */
export async function recordedCommit(file: string): Promise<string | undefined> {
  try {
    return coverageCommit(file);
  } catch {
    return undefined;
  }
}
