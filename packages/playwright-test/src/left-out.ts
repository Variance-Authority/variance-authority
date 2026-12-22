// compass: variance-authority.reach.crossings
/**
 * Which projects would run a spec and did not, as `--project` leaves them out.
 *
 * Each project's tests are cases of their own, so a spec one of them ran whole
 * is not whole while the record holds the others'. Playwright drops a project
 * before it collects, and only the configuration still says it has the spec.
 */

import type { WatchedTest } from './reached.js';

/** A project the configuration names, and what Playwright answers for it (`playwright-answers.ts`). */
export interface ConfiguredProject {
  readonly name: string;
  /** Whether Playwright collects the file, by its absolute path, for this project. */
  readonly collects: (file: string) => boolean;
  /** Whether the project's own `grep` takes a test of this title; one of no known title it may take. */
  readonly takes: (title: string | undefined) => boolean;
}

/** Where a spec ran: its absolute path, the projects by name, and its tests' titles (`grepTitle`) where the whole run was seen. */
export interface Ran {
  readonly file: string;
  readonly projects: ReadonlySet<string>;
  readonly titles?: readonly (string | undefined)[];
}

/** Where each spec of a finished run ran, by its owner. */
export function ranOf(
  tests: Iterable<Pick<WatchedTest<{ readonly name: string } | undefined>, 'owner' | 'project' | 'title'> & { readonly file: string }>,
): ReadonlyMap<string, Ran> {
  const ran = new Map<string, { readonly file: string; readonly projects: Set<string>; readonly titles: (string | undefined)[] }>();
  for (const { owner, file, project, title } of tests) {
    const here = ran.get(owner) ?? { file, projects: new Set(), titles: [] };
    ran.set(owner, here);
    here.projects.add(project?.name ?? '');
    here.titles.push(title);
  }
  return ran;
}

/**
 * The configured projects each owner's file was not run in, for an owner that
 * has any. A project whose own `grep` takes none of a file's tests is not
 * missing from it; where they were not seen, it may take one.
 */
export function leftOut(
  configured: readonly ConfiguredProject[],
  ran: ReadonlyMap<string, Ran>,
): ReadonlyMap<string, readonly string[]> {
  return new Map(
    [...ran].flatMap(([owner, { file, projects: here, titles }]) => {
      const missing = configured.filter(({ name, collects, takes }) =>
        !here.has(name) && titles?.some(takes) !== false && collects(file));
      return missing.length === 0 ? [] : [[owner, missing.map(({ name }) => name)] as const];
    }),
  );
}
