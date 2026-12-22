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
// TODO: a run of one Rstest project still lands whole: Rstest's cases carry no
// project, so the record cannot say which of them a left-out project ran.

import { idPrefix } from './cases.js';
import type { CoverageTest } from './coverage.js';
import { projectPath } from './instrumented-modules.js';

/** The files a record holds a row of, and the cases it names. */
export interface HeldTests {
  readonly files: readonly (Pick<CoverageTest, 'file'> & Partial<Pick<CoverageTest, 'preconditions'>>)[];
  readonly cases: readonly { readonly id: string; readonly file: string }[];
}

/** A project the runner's configuration describes, whether or not the run took it. */
export interface ConfiguredProject {
  /** The name its cases carry; empty for a project without one. */
  readonly name: string;
  /** Whether its patterns take the file at an absolute path. */
  readonly takes: (file: string) => boolean;
}

/** A test file a run finished, and the project that ran it; absent when the runner did not say. */
export interface RanFile {
  readonly filepath: string;
  readonly project?: string;
}

/**
 * The projects that take each file the run finished and did not run it, by the
 * file's name in the record. Where the runner named no project for a run of
 * a file, every named project that takes the file is one it did not run.
 */
export function projectsLeftOut(
  root: string,
  configured: readonly ConfiguredProject[],
  ran: readonly RanFile[],
): ReadonlyMap<string, readonly string[]> {
  // The last to describe a project decides what it takes.
  const projects = new Map(configured.map((project) => [project.name, project]));
  const ranBy = new Map<string, Set<string | undefined>>();
  for (const { filepath, project } of ran) ranBy.set(filepath, (ranBy.get(filepath) ?? new Set()).add(project));
  const leftOut = new Map<string, readonly string[]>();
  for (const [file, by] of ranBy) {
    const names = [...projects.values()].filter(({ name, takes }) => !by.has(name) && takes(file)).map(({ name }) => name);
    if (names.length > 0) leftOut.set(projectPath(root, file), names);
  }
  return leftOut;
}

/**
 * The run's rows, each incomplete where the record it lands on holds its file
 * and may hold it in a project that `leftOut` names for that file: `cases` has
 * one there, or `files` has the file and `cases` has none of it.
 *
 * Such a row also keeps the held preconditions the run did not name: a setup
 * file only the left-out project has. Without them the row would stand on other
 * inputs than the crossings it adds to, and adding would drop those crossings.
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
  const inputs = new Map(held.files.map(({ file, preconditions }) => [file, preconditions]));
  return tests.map((test) => {
    if (!leftOut.has(test.file) || !kept.has(test.file)) return test;
    const ran = new Set(test.preconditions.map(({ name }) => name));
    return {
      ...test,
      complete: false,
      preconditions: [...test.preconditions, ...(inputs.get(test.file) ?? []).filter(({ name }) => !ran.has(name))],
    };
  });
}
