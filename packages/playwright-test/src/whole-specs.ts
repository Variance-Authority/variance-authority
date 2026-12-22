// compass: variance-authority.reach.crossings
/**
 * Which specs of a run are recorded whole.
 *
 * A whole spec retires all the record held for it. So it is whole only where
 * the run reached every test its text declares (`reached.ts`), in every project
 * the record holds it for (`left-out.ts`). A recorder hands over what it saw,
 * and whoever lands the run asks here: the reporter for a whole run, and a
 * worker without one for its own part (`worker-landing.ts`).
 */

import { unlessLeftOut } from '@variance-authority/sense/journal';
import type { Landed, SeenRun } from './execution-recorder.js';
import { leftOut, ranOf, type ConfiguredProject } from './left-out.js';
import { onlyWhole, reachedOf, type WatchedTest } from './reached.js';

/** How `run` lands, by the tests whoever lands it saw end and the projects the configuration names. */
export function landedRun<Project extends { readonly name: string } | undefined>(
  { subjects, declared }: Pick<SeenRun, 'subjects' | 'declared'>,
  tests: readonly (WatchedTest<Project> & { readonly file: string })[],
  configured: readonly ConfiguredProject[],
  takes: (project: Project, title: string | undefined) => boolean,
): Landed {
  return {
    subjects: onlyWhole(subjects, declared, reachedOf(tests, takes)),
    rowsOf: (rows, cases, heldOf) => unlessLeftOut(rows, leftOut(configured, ranOf(tests)), cases, heldOf),
  };
}
