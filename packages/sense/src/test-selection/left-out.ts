// compass: variance-authority.reach.crossings
/**
 * Whether a run that left a file's other projects out may answer for the file.
 *
 * A row names a file, and a complete one retires all the record held for it.
 * Each project's cases are cases of their own, so the run of one says nothing
 * of the others: while the record holds the file's cases in a left-out project,
 * the file's row is incomplete, which keeps its crossings and selects it until
 * every project ran. A file the record never held in that project has nothing to
 * lose, so a record that one project alone feeds still narrows.
 */

// TODO: only Playwright's recording names the projects a run left out. Jest's
// `--selectProjects` and the `--project` of Vitest and Rstest still land whole.

import { idPrefix } from './cases.js';
import type { CoverageTest } from './coverage.js';

/**
 * The run's rows, each incomplete where `held`, the cases of the record it lands
 * on, has one of its file in a project that `leftOut` names for that file. A
 * record that names no case (`held` absent) may hold any project's crossings.
 */
export function unlessLeftOut(
  tests: readonly CoverageTest[],
  leftOut: ReadonlyMap<string, readonly string[]>,
  held: readonly { readonly id: string; readonly file: string }[] | undefined,
): readonly CoverageTest[] {
  const kept = held === undefined
    ? new Set(leftOut.keys())
    : new Set(held.filter(({ id, file }) =>
      // A case's id starts with its project, the only place the index names one.
      leftOut.get(file)?.some((project) => id.startsWith(idPrefix(file, project === '' ? undefined : project)))).map(({ file }) => file));
  return tests.map((test) => (kept.has(test.file) ? { ...test, complete: false } : test));
}
