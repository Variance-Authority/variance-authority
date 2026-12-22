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

/** The last attempt at a test: how it ended, and whether its worker handed over what it entered. */
export interface LastAttempt {
  /** Absent where the runner gave none. */
  readonly status: string | undefined;
  readonly handed: boolean;
}

/**
 * Whether a test's last attempt leaves its spec's claim to be whole standing:
 * it passed and its worker handed over what it entered, or it skipped itself.
 *
 * A skip is not a gap, for the reason `usableOutcome` in
 * `@variance-authority/sense` gives. A test skipped because another failed is
 * one, and so is any test that stopped early, `test.fail()` included: it
 * recorded only as far as it got, and nothing shows the undercount.
 */
export function settled(last: LastAttempt | undefined, expected: string): boolean {
  if (last?.status === 'passed') return last.handed;
  return last?.status === 'skipped' && expected === 'skipped';
}
