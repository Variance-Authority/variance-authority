// compass: variance-authority.reach.crossings
/**
 * Whether a run that left a file's other projects out may answer for the file.
 *
 * A row names a file, and a complete one retires all the record held for it.
 * Each project's cases are cases of their own, so the run of one says nothing
 * of the others: while the record holds the file's cases in a left-out project,
 * the file's row is incomplete, which keeps its crossings and selects it until
 * every project ran. A file it holds without any case does not say which project
 * entered what, so its row is incomplete too. A file the record never held in
 * that project has nothing to lose, so a record that one project alone feeds
 * still narrows.
 */

// TODO: a file with a case may also hold crossings no case names, which a
// left-out project may have made; the case index does not say. Issue 2985.
// TODO: only Playwright's recording names the projects a run left out. Jest's
// `--selectProjects` and the `--project` of Vitest and Rstest still land whole.

import { idPrefix } from './cases.js';
import type { CoverageTest } from './coverage.js';

/** The files a record holds a row of, and the cases it names. */
export interface HeldTests {
  readonly files: readonly { readonly file: string }[];
  readonly cases: readonly { readonly id: string; readonly file: string }[];
}

/**
 * The run's rows, each incomplete where the record it lands on holds its file
 * and may hold it in a project that `leftOut` names for that file: `cases` has
 * one there, or `files` has the file and `cases` has none of it.
 */
export function unlessLeftOut(
  tests: readonly CoverageTest[],
  leftOut: ReadonlyMap<string, readonly string[]>,
  held: HeldTests,
): readonly CoverageTest[] {
  const named = new Set(held.cases.map(({ file }) => file));
  const kept = new Set([
    ...held.files.filter(({ file }) => !named.has(file)),
    // A case's id starts with its project, the only place the index names one.
    ...held.cases.filter(({ id, file }) => leftOut.get(file)?.some((project) => id.startsWith(idPrefix(file, project === '' ? undefined : project)))),
  ].map(({ file }) => file));
  return tests.map((test) => (leftOut.has(test.file) && kept.has(test.file) ? { ...test, complete: false } : test));
}
