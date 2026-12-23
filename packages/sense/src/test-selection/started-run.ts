// compass: variance-authority.acquisition.suite-observation
import type { CoverageTest } from './coverage.js';
import { projectPath } from './instrumented-modules.js';
import type { StartedProgram, StartedPrograms } from './started-programs.js';
import startedWatch from './started-watch.cjs';

/**
 * What a run's test files started, by repository path, from what their workers wrote.
 *
 * `pages` are the files that ran in a page, which can start no program: none, unless
 * another project ran the same file in a worker. What a server command of the
 * page's starts belongs to the runner's own process, and is not seen.
 */
export function startedByPath(runDirectory: string, root: string, pages: readonly string[] = []): ReadonlyMap<string, readonly StartedProgram[]> {
  const byPath = new Map<string, readonly StartedProgram[]>(pages.map((file) => [file, []]));
  for (const [file, started] of startedWatch.readStarted(runDirectory)) byPath.set(projectPath(root, file), started);
  return byPath;
}

/** Each test with what it started, or with one answer for all; one nobody watched stays without. */
export function withStarted(tests: readonly CoverageTest[], started: ReadonlyMap<string, readonly StartedProgram[]> | 'unwatchable'): CoverageTest[] {
  return tests.map((test) => {
    const startedPrograms: StartedPrograms | undefined = started === 'unwatchable' ? started : started.get(test.file);
    return startedPrograms === undefined ? test : { ...test, startedPrograms };
  });
}

/** Who watches a Playwright worker, over every spec it runs. */
const WORKER = 'worker';

/** Watch the Node programs this process starts from here, for a runner that runs many test files in it. */
export function watchStarted(): void {
  startedWatch.install(WORKER);
}

/**
 * The Node programs this process started since the last call, and those still
 * running, as the test file it is asked for made them: that file is the caller
 * where the stack held no repository module.
 */
export function startedSince(root: string): (testFile: string) => readonly StartedProgram[] {
  return startedWatch.drain(WORKER, root) ?? (() => []);
}
