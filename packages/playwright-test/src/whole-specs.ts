// compass: variance-authority.reach.crossings
/**
 * Which specs of a run are recorded whole.
 *
 * A whole spec retires all the record held for it. So it is whole only where
 * the run reached every test its text declares (`reached.ts`), and where the
 * record cannot hold it for a project the run left out, as `--project` does.
 * Playwright drops such a project before it collects, so a finished run does not
 * say which specs it has; `sense` works out which were left out. A recorder
 * hands over what it saw, and whoever lands the run asks here: the reporter for
 * a whole run, and a worker without one for its own part (`worker-landing.ts`).
 */

import { projectsLeftOut } from '@variance-authority/sense/journal';
import type { Landed, SeenRun } from './execution-recorder.js';
import { onlyWhole, reachedOf, type WatchedTest } from './reached.js';

/**
 * How `run` lands, by the tests whoever lands it saw end and the projects the
 * configuration names. A project whose own `grep` takes none of a spec's tests
 * that ran is not missing from the spec; it may take one of no known title.
 */
export function landedRun<Project extends { readonly name: string } | undefined>(
  { subjects, declared }: Pick<SeenRun, 'subjects' | 'declared'>,
  tests: readonly WatchedTest<Project>[],
  configured: readonly Project[],
  takes: (project: Project, title: string | undefined) => boolean,
): Landed {
  const titles = new Map<string, Set<string | undefined>>();
  for (const { owner, title } of tests) titles.set(owner, (titles.get(owner) ?? new Set()).add(title));
  return {
    subjects: onlyWhole(subjects, declared, reachedOf(tests, takes)),
    leftOut: projectsLeftOut(
      configured.map((project) => ({
        name: project?.name ?? '',
        takes: (owner) => [...(titles.get(owner) ?? [])].some((title) => takes(project, title)),
      })),
      tests.map(({ owner, project }) => ({ filepath: owner, project: project?.name ?? '' })),
    ),
  };
}
