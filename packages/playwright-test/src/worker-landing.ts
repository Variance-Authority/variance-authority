// compass: variance-authority.reach.crossings
/** How a worker lands its own part of a run, where no reporter folds the workers' parts into one. */

import type { FullProject } from '@playwright/test/reporter';
import { resolve } from 'node:path';
import type { Landing } from './execution-recorder.js';
import { configuredProjects, takes } from './playwright-answers.js';
import { landedRun } from './whole-specs.js';

/** Say what a run with no reporter to fold its workers loses. */
export function unreported(): void {
  process.stderr.write(
    'variance-authority: execution recording is on without its reporter; add ' +
      '`@variance-authority/playwright-test/reporter` to `reporter`, or a spec that no one ' +
      'worker runs whole, that two projects run, or that records only through ' +
      'createVariance(), runs every time.\n',
  );
}

/** The landing of a worker of `project`, under a configuration that names `projects`. */
export function workerLanding(project: FullProject, projects: readonly FullProject[]): Landing {
  return (run) => {
    unreported();
    // A case of no known title: the worker sees no test it did not run.
    const tests = run.cases.map(({ file, name, stopped }) =>
      ({ owner: file, file: resolve(run.root, file), name, project, title: undefined, settled: stopped === false }));
    return landedRun(run, tests, configuredProjects(projects), takes);
  };
}
