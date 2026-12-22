// compass: variance-authority.reach.crossings
/**
 * Whether a run that left a file's other projects out may answer for the file.
 *
 * A row names a file, and a complete one retires all the record held for it.
 * Each project's cases are cases of their own, so the run of one says nothing
 * of the others: while the record holds a left-out project, the file's row is
 * incomplete, which keeps its crossings and selects it until every project ran.
 * A project the record never held has nothing to lose, so a record that one
 * project alone feeds still narrows.
 */

// TODO: only Playwright's recording names the projects a run left out. Jest's
// `--selectProjects` and the `--project` of Vitest and Rstest still land whole.

import type { CoverageTest } from './coverage.js';

/** What a record holds of the projects asked about. */
export interface HeldProjects {
  /** Those it has a case of, of any file. Absent when it names no case. */
  readonly projects?: ReadonlySet<string>;
}

/**
 * The run's rows, each incomplete where the record may hold a project of its
 * file that `leftOut` names. `named` are the files the run named a case for,
 * and `held` what the record holds of those projects, absent without a record.
 */
export function unlessLeftOut(
  tests: readonly CoverageTest[],
  leftOut: ReadonlyMap<string, readonly string[]>,
  named: ReadonlySet<string>,
  held: HeldProjects | undefined,
): readonly CoverageTest[] {
  if (held === undefined) return tests;
  // Crossings no case is named for, in the record or in this run's file, may be a left-out project's.
  return tests.map((test) =>
    leftOut.get(test.file)?.some((project) => held.projects?.has(project) !== false || !named.has(test.file)) === true
      ? { ...test, complete: false }
      : test);
}
