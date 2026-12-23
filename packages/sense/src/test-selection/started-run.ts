// compass: variance-authority.reach.crossings
import { rm } from 'node:fs/promises';
import { physical } from '../physical.js';
import { repositoryFrame } from './attempts-record.js';
import type { CoverageTest } from './coverage.js';
import { insideRoot, projectPath, readWritten } from './instrumented-modules.js';
import type { StartedProgram } from './started-programs.js';
import startedWatch from './started-watch.cjs';

/**
 * What a run's test files started, by repository path, from what their workers
 * wrote: the starts of every run of a file, by whichever project. `ran` names a
 * file once for each time the runner ran it, and a file with fewer answers than
 * that has no entry: one project's list says nothing of a run nobody watched, as
 * in a project without the recorder or in a page.
 */
export async function startedByPath(runDirectory: string, root: string, ran: readonly string[]): Promise<ReadonlyMap<string, readonly StartedProgram[]>> {
  const byPath = new Map<string, StartedProgram[]>();
  const unanswered = new Map<string, number>();
  for (const file of ran) unanswered.set(projectPath(root, file), (unanswered.get(projectPath(root, file)) ?? 0) + 1);
  const from = physical(root);
  const named = (file: string): string | undefined => insideRoot(from, file) ? projectPath(from, file) : undefined;
  for (const bytes of await readWritten(startedWatch.startedDirectory(runDirectory))) {
    const { file, started } = startedWatch.read(bytes.toString('utf8'));
    const test = projectPath(root, file);
    unanswered.set(test, (unanswered.get(test) ?? 0) - 1);
    byPath.set(test, [...byPath.get(test) ?? [], ...started.map(({ stack, program }) => ({
      // The nearest repository module on the stack, or the test file where the stack holds none.
      caller: repositoryFrame(stack, from)?.file ?? test,
      program: program === null ? null : named(physical(program)) ?? null,
    }))]);
  }
  for (const [test, runs] of unanswered) if (runs > 0) byPath.delete(test);
  return byPath;
}

/** Each test with what it started. One with no entry keeps the answer it has, or none. */
export function withStarted(tests: readonly CoverageTest[], started: ReadonlyMap<string, readonly StartedProgram[]>): CoverageTest[] {
  return tests.map((test) => {
    const startedPrograms = started.get(test.file);
    return startedPrograms === undefined ? test : { ...test, startedPrograms };
  });
}

/** Remove a run's directory, and the starts its workers write beside it. */
export async function removeRunDirectory(runDirectory: string): Promise<void> {
  await Promise.all([runDirectory, startedWatch.startedDirectory(runDirectory)]
    .map((directory) => rm(directory, { recursive: true, force: true })));
}
