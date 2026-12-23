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
  /** Whether it has tests in the file, called as the run calls it. */
  readonly takes: (file: string) => boolean;
}

/** A test file a run finished, and the project that ran it; absent when the runner did not say. */
export interface RanFile {
  readonly filepath: string;
  readonly project?: string;
}

/**
 * The projects that take each file the run finished and did not run it, by the
 * file's name in the record: `recorded` says it, for a run that calls its files
 * something else. Where the runner named no project for a run of a file, every
 * named project that takes the file is one it did not run.
 *
 * Every runner's answer comes from here; what differs is only who says that a
 * project takes a file.
 */
export function projectsLeftOut(
  configured: readonly ConfiguredProject[],
  ran: readonly RanFile[],
  recorded: (file: string) => string = (file) => file,
): ReadonlyMap<string, readonly string[]> {
  const leftOut = new Map<string, readonly string[]>();
  for (const [file, by] of projectsOf(ran)) {
    const names = new Set(configured.filter(({ name, takes }) => !by.has(name) && takes(file)).map(({ name }) => name));
    if (names.size > 0) leftOut.set(recorded(file), [...names]);
  }
  return leftOut;
}

/** The projects of a run, the last to describe one deciding what it takes: a runner's resolved configuration comes after the one written. */
export function describedProjects(described: readonly (() => readonly ConfiguredProject[])[]): readonly ConfiguredProject[] {
  return [...new Map(described.flatMap((projects) => projects()).map((project) => [project.name, project])).values()];
}

/** The projects that ran each file, by the file's name in the record: `''` for one without a name, or not said. */
export function projectsThatRan(root: string, ran: readonly RanFile[]): ReadonlyMap<string, readonly string[]> {
  return new Map([...projectsOf(ran)].map(([file, by]) => [projectPath(root, file), [...by].map((project) => project ?? '')]));
}

function projectsOf(ran: readonly RanFile[]): ReadonlyMap<string, ReadonlySet<string | undefined>> {
  const ranBy = new Map<string, Set<string | undefined>>();
  for (const { filepath, project } of ran) ranBy.set(filepath, (ranBy.get(filepath) ?? new Set()).add(project));
  return ranBy;
}

/**
 * The run's rows, each incomplete where the record it lands on holds its file
 * and may hold it in a project that `leftOut` names for that file: `cases` has
 * one there, or `files` has the file and `cases` has none of it. `ranBy` is for
 * a run that left out projects it cannot all name: a case held in a project that
 * is not among those that ran its file is in one the run left out.
 *
 * Such a row also keeps the held preconditions the run did not name: a setup
 * file only the left-out project has. Without them the row would stand on other
 * inputs than the crossings it adds to, and adding would drop those crossings.
 */
export function unlessLeftOut(
  tests: readonly CoverageTest[],
  leftOut: ReadonlyMap<string, readonly string[]>,
  held: HeldTests,
  ranBy?: ReadonlyMap<string, readonly string[]>,
): readonly CoverageTest[] {
  const named = new Set(held.cases.map(({ file }) => file));
  // A case's id starts with its project, the only place the index names one.
  const inOneOf = (id: string, file: string, projects: readonly string[] | undefined) =>
    projects?.some((project) => id.startsWith(idPrefix(file, project === '' ? undefined : project)));
  const kept = new Set([
    ...held.files.filter(({ file }) => leftOut.has(file) && !named.has(file)),
    ...held.cases.filter(({ id, file }) => inOneOf(id, file, leftOut.get(file)) === true || inOneOf(id, file, ranBy?.get(file)) === false),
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
