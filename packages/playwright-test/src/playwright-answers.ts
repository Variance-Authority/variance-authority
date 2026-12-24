// compass: variance-authority.reach.crossings
/**
 * What Playwright answers about a run: the tests it reports, and which of them
 * a project takes. Whether a run reached a whole spec is decided from
 * these answers in `reached.ts` and `whole-specs.ts`, and neither reads Playwright.
 */

import type { FullProject, Suite, TestCase, TestResult } from '@playwright/test/reporter';
import { createRequire } from 'node:module';
import type { LastAttempt, WatchedTest } from './reached.js';
import { attemptKey, fileOwner, testCaseOf } from './test-coordinate.js';

type Matcher = (patterns: unknown) => (text: string) => boolean;

/** Playwright's own readings of a project's patterns: `files` of `testMatch` and `testIgnore`, `titles` of `grep` and `grepInvert`. */
export function playwrightMatchers(): { readonly files: Matcher; readonly titles: Matcher } {
  // The `playwright` installed beside the adopter's `@playwright/test`, not
  // ours, and an internal no export of it opens: only a load from there reaches it.
  const playwright = createRequire(createRequire(import.meta.url).resolve('@playwright/test/package.json'));
  const { createFileMatcher, createTitleMatcher } = playwright('playwright/lib/util') as {
    readonly createFileMatcher: Matcher;
    readonly createTitleMatcher: Matcher;
  };
  return { files: (patterns) => createFileMatcher(patterns), titles: (patterns) => createTitleMatcher(patterns) };
}

/**
 * The tests of a finished run as Playwright reports them. `attempts` are the
 * ones a worker handed evidence of, and `settled` judges the last of each test.
 */
export function reportedTests(
  root: string,
  suite: Suite | undefined,
  attempts: ReadonlySet<string>,
  settled: (last: LastAttempt | undefined, expected: string) => boolean,
): readonly WatchedTest<FullProject | undefined>[] {
  return (suite?.allTests() ?? []).map((test) => {
    const last = test.results.at(-1);
    return {
      owner: fileOwner(root, test.location.file),
      name: testCaseOf(test).name,
      project: test.parent.project(),
      title: grepTitle(test),
      settled: settled(last && { status: last.status, handed: attempts.has(attemptKey(test.id, last.retry)) }, test.expectedStatus),
    };
  });
}

/** The files of each attempt a worker owes an answer for: the one that declares the test, and the one loaded to run it. */
export function attemptedFiles(suite: Suite | undefined): readonly string[] {
  return (suite?.allTests() ?? []).flatMap((test) =>
    test.results.filter(begun).flatMap(() => [...new Set([test.location.file, loadedToRun(test)])]));
}

/**
 * Whether anything of the test was run. Playwright begins one with a step for its
 * hooks and fixtures; one its text skips has at most the step that ends the tests
 * before it. Read of the attempt, since the text may skip in the worker and not in
 * the process that lists the tests, or the reverse.
 */
function begun({ status, steps }: TestResult): boolean {
  return status !== 'skipped' || steps.some(({ title }) => title !== 'After Hooks');
}

function loadedToRun(test: TestCase): string {
  let suite: Suite | undefined = test.parent;
  while (suite !== undefined && suite.type !== 'file') suite = suite.parent;
  return suite?.location?.file ?? test.location.file;
}

/**
 * What a project's `grep` reads of a test after the project's name, as
 * Playwright spells it; `undefined` from a Playwright that does not say.
 */
function grepTitle(test: TestCase): string | undefined {
  // The root suite's empty title and the project's come first.
  const above = ` ${test.parent.project()?.name ?? ''} `;
  const read = (test as unknown as { _grepTitleWithTags?(): string })._grepTitleWithTags?.();
  return read?.startsWith(above) ? read.slice(above.length) : undefined;
}

/** Whether a project's own `grep` takes the test of `title`, by Playwright's own matcher. One of no known title it may take. */
export function takes(project: FullProject | undefined, title: string | undefined): boolean {
  if (project === undefined || title === undefined) return true;
  let taken = greps.get(project);
  if (taken === undefined) greps.set(project, taken = grepped(project));
  return taken(`${project.name} ${title}`);
}

/** Each project's `grep`, built once: a run asks it of every title. */
const greps = new WeakMap<FullProject, (read: string) => boolean>();

function grepped({ grep, grepInvert }: FullProject): (read: string) => boolean {
  const { titles } = playwrightMatchers();
  const [matches, inverts] = [titles(grep), grepInvert === null ? undefined : titles(grepInvert)];
  return (read) => matches(read) && inverts?.(read) !== true;
}
