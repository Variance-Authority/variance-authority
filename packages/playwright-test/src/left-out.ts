// compass: variance-authority.reach.crossings
/**
 * Which projects of the configuration a spec did not run in, as `--project`
 * leaves them out.
 *
 * Playwright drops a project before it collects, so a finished run does not say
 * which specs that project has. The record does: `sense` keeps a spec incomplete
 * only while it holds the spec's cases in a project named here.
 */

import type { WatchedTest } from './reached.js';

/**
 * The `configured` projects each owner's spec was not run in, for an owner that
 * has any. A project whose own `grep` takes none of the tests that ran is not
 * missing from the spec; it may take one of no known title.
 */
export function leftOut<Project extends { readonly name: string } | undefined>(
  configured: readonly Project[],
  tests: Iterable<Pick<WatchedTest<Project>, 'owner' | 'project' | 'title'>>,
  takes: (project: Project, title: string | undefined) => boolean,
): ReadonlyMap<string, readonly string[]> {
  const ran = new Map<string, { readonly projects: Set<string>; readonly titles: Set<string | undefined> }>();
  for (const { owner, project, title } of tests) {
    const here = ran.get(owner) ?? { projects: new Set(), titles: new Set() };
    ran.set(owner, here);
    here.projects.add(project?.name ?? '');
    here.titles.add(title);
  }
  return new Map(
    [...ran].flatMap(([owner, { projects, titles }]) => {
      const missing = configured.filter((project) =>
        !projects.has(project?.name ?? '') && [...titles].some((title) => takes(project, title)));
      return missing.length === 0 ? [] : [[owner, missing.map((project) => project?.name ?? '')] as const];
    }),
  );
}
