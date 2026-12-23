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
// TODO: a run of one Rstest project still lands whole, as do one of a Jest
// project without a name and a Vitest run under a project filter for a file held
// without a case, such as one that ran in a page. Issue 2961.

import { idPrefix } from './cases.js';
import type { CoverageTest } from './coverage.js';

/** The files a record holds a row of, and the cases it names. */
export interface HeldTests {
  readonly files: readonly (Pick<CoverageTest, 'file'> & Partial<Pick<CoverageTest, 'preconditions'>>)[];
  readonly cases: readonly { readonly id: string; readonly file: string }[];
}

/** A project the runner's configuration describes, whether or not the run took it. */
export interface ConfiguredProject {
  /** The name its cases carry; empty for a project without one. */
  readonly name: string;
  /** Whether it has tests in the file, called as the run calls it. */
  readonly takes: (file: string) => boolean;
}

/** A test file a run finished, and the project that ran it; empty for one without a name. */
export interface RanFile {
  readonly filepath: string;
  readonly project: string;
}

/** What a runner that drops the projects a filter left out can still say of a run's projects. */
export interface RunProjects {
  /** The projects the runner kept. */
  readonly live: readonly ConfiguredProject[];
  /** Whether the filter left out a project of this name; absent where the run has no filter. */
  readonly filteredOut?: (project: string) => boolean;
}

/**
 * The projects that take each file the run finished and did not run it, by the
 * path the run gave the file. Runners differ only in who says that a project
 * takes a file.
 */
export function projectsLeftOut(
  configured: readonly ConfiguredProject[],
  ran: readonly RanFile[],
): ReadonlyMap<string, readonly string[]> {
  const leftOut = new Map<string, readonly string[]>();
  for (const [file, by] of projectsOf(ran)) {
    const names = new Set(configured.filter(({ name, takes }) => !by.has(name) && takes(file)).map(({ name }) => name));
    if (names.size > 0) leftOut.set(file, [...names]);
  }
  return leftOut;
}

function projectsOf(ran: readonly RanFile[]): ReadonlyMap<string, ReadonlySet<string>> {
  const ranBy = new Map<string, Set<string>>();
  for (const { filepath, project } of ran) ranBy.set(filepath, (ranBy.get(filepath) ?? new Set()).add(project));
  return ranBy;
}

/** The project whose name {@link idPrefix} put in the id of a case of `file`; empty where it put none. */
function projectOf(id: string, file: string): string {
  return id.startsWith(idPrefix(file, undefined)) ? '' : id.slice(1, id.indexOf(`| ${file} > `));
}

/**
 * The run's rows, each incomplete where the record it lands on holds its file
 * and may hold it in a project that `leftOut` names for that file: `cases` has
 * one there, or `files` has the file and `cases` has none of it. A case of a
 * project `filteredOut` takes counts the same: the runner says that much of a
 * project whose files it can no longer name.
 *
 * Such a row also keeps the held preconditions the run did not name: a setup
 * file only the left-out project has. Without them the row would stand on other
 * inputs than the crossings it adds to, and adding would drop those crossings.
 */
export function unlessLeftOut(
  tests: readonly CoverageTest[],
  leftOut: ReadonlyMap<string, readonly string[]>,
  held: HeldTests,
  filteredOut: RunProjects['filteredOut'] = () => false,
): readonly CoverageTest[] {
  const named = new Set(held.cases.map(({ file }) => file));
  // A case's id starts with its project, the only place the index names one.
  const inLeftOut = (id: string, file: string) =>
    leftOut.get(file)?.some((project) => id.startsWith(idPrefix(file, project === '' ? undefined : project))) === true;
  const kept = new Set([
    ...held.files.filter(({ file }) => leftOut.has(file) && !named.has(file)),
    ...held.cases.filter(({ id, file }) => inLeftOut(id, file) || filteredOut(projectOf(id, file))),
  ].map(({ file }) => file));
  const inputs = new Map(held.files.map(({ file, preconditions }) => [file, preconditions]));
  return tests.map((test) => {
    if (!kept.has(test.file)) return test;
    const ran = new Set(test.preconditions.map(({ name }) => name));
    return {
      ...test,
      complete: false,
      preconditions: [...test.preconditions, ...(inputs.get(test.file) ?? []).filter(({ name }) => !ran.has(name))],
    };
  });
}
