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

// TODO: only Playwright's reporter names the projects a run left out. Jest's
// `--selectProjects` and the `--project` of Vitest and Rstest still land whole.

import { idPrefix, type CaseCoordinate } from './cases.js';
import type { CoverageTest } from './coverage.js';

/**
 * The run's rows, each incomplete where the record may hold a project of its
 * file that `leftOut` names. `named` are the files the run named a case for,
 * and `held` the record's cases, absent when it names none.
 */
export function unlessLeftOut(
  tests: readonly CoverageTest[],
  leftOut: ReadonlyMap<string, readonly string[]>,
  named: ReadonlySet<string>,
  held: readonly Pick<CaseCoordinate, 'id' | 'file'>[] | undefined,
): readonly CoverageTest[] {
  const left = [...new Set([...leftOut.values()].flat())];
  const projects = held === undefined ? undefined : new Set(held.flatMap(({ id, file }) =>
    left.filter((project) => id.startsWith(idPrefix(file, project === '' ? undefined : project)))));
  // Crossings no case is named for, in the record or in this run's file, may be a left-out project's.
  return tests.map((test) =>
    leftOut.get(test.file)?.some((project) => projects === undefined || !named.has(test.file) || projects.has(project)) === true
      ? { ...test, complete: false }
      : test);
}
