// compass: variance-authority.reach.crossings
/**
 * What Playwright answers about a run: the tests it reports, and which files
 * and tests a project takes. Whether a run reached a whole spec is decided from
 * these answers in `reached.ts` and `left-out.ts`, and neither reads Playwright.
 */

import type { FullProject, Suite, TestCase } from '@playwright/test/reporter';
import { createRequire } from 'node:module';
import { sep } from 'node:path';
import type { ConfiguredProject } from './left-out.js';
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
): readonly (WatchedTest<FullProject | undefined> & { readonly file: string })[] {
  return (suite?.allTests() ?? []).map((test) => {
    const last = test.results.at(-1);
    return {
      file: test.location.file,
      owner: fileOwner(root, test.location.file),
      name: testCaseOf(test).name,
      project: test.parent.project(),
      title: grepTitle(test),
      settled: settled(last && { status: last.status, handed: attempts.has(attemptKey(test.id, last.retry)) }, test.expectedStatus),
    };
  });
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

/** The projects of a configuration. Playwright's matchers are loaded at the first question a project is asked. */
export function configuredProjects(projects: readonly FullProject[]): readonly ConfiguredProject[] {
  return projects.map((project) => {
    let collects: ((file: string) => boolean) | undefined;
    return {
      name: project.name,
      takes: (title) => takes(project, title),
      collects: (file) => (collects ??= collector(project))(file),
    };
  });
}

/**
 * Whether Playwright collects a file for a project, by its `testDir`, `testMatch`
 * and `testIgnore`. Playwright's own walk also drops a file by its extension and,
 * under `respectGitIgnore`, an ignored one: a file only those leave out is taken
 * for the project's, which records its spec incomplete and never whole.
 */
function collector(project: FullProject): (file: string) => boolean {
  const { files } = playwrightMatchers();
  const [matches, ignores] = [files(project.testMatch), files(project.testIgnore)];
  const under = project.testDir.endsWith(sep) ? project.testDir : `${project.testDir}${sep}`;
  return (file) => file.startsWith(under) && matches(file) && !ignores(file);
}
