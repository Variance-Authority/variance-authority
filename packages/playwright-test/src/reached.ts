// compass: variance-authority.reach.crossings
/**
 * Whether a run reached every test a spec declares.
 *
 * Only a whole spec may retire what earlier runs recorded for it, and no
 * worker can tell: a test `--grep` left out, or one `--max-failures` never
 * started, runs no fixture that could say so. So the worker counts the tests
 * the spec's text declares, and that count is compared here with how many the
 * run reached. A spec with no count is not known to be whole, so it is not.
 */

import type { ObservedSubject } from '@variance-authority/sense/journal';
import type { FullProject, Suite, TestCase } from '@playwright/test/reporter';
import { playwrightMatchers } from './file-selection.js';
import { attemptKey, fileOwner, testCaseOf } from './test-coordinate.js';

/** One test one project was to run, as whoever watched it end saw it. */
export interface WatchedTest<Project> {
  readonly owner: string;
  readonly name: string;
  readonly project: Project;
  /** What a `grep` reads after the project's name (`grepTitle`). */
  readonly title: string | undefined;
  /** Whether the run holds evidence of the whole test. */
  readonly settled: boolean;
}

/**
 * How many tests of each spec a run reached, by the spec's owner. A spec with
 * a test that did not settle has no entry.
 *
 * Every project runs the tests the one text declares, except those its own
 * `grep` never takes, so a spec is reached as far as the project that missed
 * the most of them.
 */
export function reachedOf<Project>(
  tests: Iterable<WatchedTest<Project>>,
  takes: (project: Project, title: string | undefined) => boolean,
): ReadonlyMap<string, number> {
  const specs = new Map<string, { readonly titles: Map<string, string | undefined>; readonly ran: Map<Project, Set<string>> }>();
  const missed = new Set<string>();
  for (const { owner, name, project, title, settled } of tests) {
    if (!settled) missed.add(owner);
    const spec = specs.get(owner) ?? { titles: new Map(), ran: new Map() };
    specs.set(owner, spec);
    spec.titles.set(name, title);
    spec.ran.set(project, (spec.ran.get(project) ?? new Set()).add(name));
  }
  return new Map(
    [...specs].flatMap(([owner, { titles, ran }]) => missed.has(owner) ? [] : [[
      owner,
      Math.min(...[...ran].map(([project, names]) =>
        [...titles].filter(([name, title]) => names.has(name) || !takes(project, title)).length)),
    ] as const]),
  );
}

/** The tests of a finished run as Playwright reports them. `attempts` are the ones a worker handed evidence of. */
export function reportedTests(root: string, suite: Suite | undefined, attempts: ReadonlySet<string>): readonly WatchedTest<FullProject | undefined>[] {
  return (suite?.allTests() ?? []).map((test) => ({
    owner: fileOwner(root, test.location.file),
    name: testCaseOf(test).name,
    project: test.parent.project(),
    title: grepTitle(test),
    settled: settled(test, attempts),
  }));
}

/**
 * What a project's `grep` reads of a test after the project's name, as
 * Playwright spells it; `undefined` from a Playwright that does not say.
 */
export function grepTitle(test: TestCase): string | undefined {
  // The root suite's empty title and the project's come first.
  const above = ` ${test.parent.project()?.name ?? ''} `;
  return (test as unknown as { _grepTitleWithTags?(): string })._grepTitleWithTags?.().slice(above.length);
}

/** Whether a project's own `grep` takes the test of `title`, by Playwright's own matcher. One of no known title it may take. */
export function takes(project: FullProject | undefined, title: string | undefined): boolean {
  if (project === undefined || title === undefined) return true;
  const { titles } = playwrightMatchers();
  const read = `${project.name} ${title}`;
  return titles(project.grep)(read) && !(project.grepInvert !== null && titles(project.grepInvert)(read));
}

/** The subjects, each left complete only where the run reached every test its owner declares. */
export function onlyWhole(
  subjects: readonly ObservedSubject[],
  declared: Readonly<Record<string, number>>,
  reached: ReadonlyMap<string, number>,
): readonly ObservedSubject[] {
  return subjects.map((subject) =>
    (reached.get(subject.owner) ?? 0) >= (declared[subject.owner] ?? Infinity) ? subject : { ...subject, complete: false },
  );
}

/**
 * Whether a test's last attempt passed and its worker handed over what it
 * entered, or skipped itself, as `usableOutcome` in `completed.ts` allows. A
 * test Playwright skipped because another failed still expects to pass.
 */
function settled(test: TestCase, attempts: ReadonlySet<string>): boolean {
  const last = test.results.at(-1);
  if (last?.status === 'passed') return attempts.has(attemptKey(test.id, last.retry));
  return last?.status === 'skipped' && test.expectedStatus === 'skipped';
}
