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
import { attemptKey, fileOwner, testCaseOf } from './test-coordinate.js';

/**
 * How many tests of each spec a finished run reached, by the spec's owner. A
 * spec with a test the run planned and did not reach has no entry.
 *
 * Every project runs the tests the one text declares, except those its own
 * `grep` never takes, so a spec is reached as far as the project that missed
 * the most of them. `attempts` are the ones a worker handed evidence of.
 */
export function reachedOf(root: string, suite: Suite | undefined, attempts: ReadonlySet<string>): ReadonlyMap<string, number> {
  const specs = new Map<string, { readonly seen: Map<string, TestCase>; readonly ran: Map<FullProject | undefined, Set<string>> }>();
  const missed = new Set<string>();
  for (const test of suite?.allTests() ?? []) {
    const owner = fileOwner(root, test.location.file);
    if (!settled(test, attempts)) missed.add(owner);
    const spec = specs.get(owner) ?? { seen: new Map(), ran: new Map() };
    specs.set(owner, spec);
    const { name } = testCaseOf(test);
    spec.seen.set(name, test);
    const project = test.parent.project();
    spec.ran.set(project, (spec.ran.get(project) ?? new Set()).add(name));
  }
  return new Map(
    [...specs].flatMap(([owner, { seen, ran }]) => missed.has(owner) ? [] : [[
      owner,
      Math.min(...[...ran].map(([project, names]) =>
        [...seen].filter(([name, test]) => names.has(name) || (project !== undefined && !takes(project, test))).length)),
    ] as const]),
  );
}

/** Whether a project's own `grep` takes a test, matched as Playwright does: every title from the project's name down, then the tags. */
export function takes({ name, grep, grepInvert }: FullProject, test: TestCase): boolean {
  const title = [name, ...test.titlePath().slice(2), ...test.tags].join(' ');
  const matches = (patterns: RegExp | readonly RegExp[]) => [patterns].flat().some((pattern) => title.search(pattern) !== -1);
  return matches(grep) && !(grepInvert !== null && matches(grepInvert));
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
