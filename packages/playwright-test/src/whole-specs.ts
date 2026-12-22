// compass: variance-authority.reach.crossings
/**
 * Which specs of a run are recorded whole.
 *
 * A whole spec retires all the record held for it. So it is whole only where
 * the run reached every test its text declares (`reached.ts`), and where the
 * record cannot hold it for a project the run left out (`left-out.ts`). A recorder
 * hands over what it saw, and whoever lands the run asks here: the reporter for
 * a whole run, and a worker without one for its own part (`worker-landing.ts`).
 */

import type { Landed, SeenRun } from './execution-recorder.js';
import { leftOut } from './left-out.js';
import { onlyWhole, reachedOf, type WatchedTest } from './reached.js';

/** How `run` lands, by the tests whoever lands it saw end and the projects the configuration names. */
export function landedRun<Project extends { readonly name: string } | undefined>(
  { subjects, declared }: Pick<SeenRun, 'subjects' | 'declared'>,
  tests: readonly WatchedTest<Project>[],
  configured: readonly Project[],
  takes: (project: Project, title: string | undefined) => boolean,
): Landed {
  return {
    subjects: onlyWhole(subjects, declared, reachedOf(tests, takes)),
    leftOut: leftOut(configured, tests, takes),
  };
}
