// compass: variance-authority.reach.crossings
import { rm } from 'node:fs/promises';
import { physical } from '../physical.js';
import { repositoryFrame } from './attempts-record.js';
import type { CoverageTest } from './coverage.js';
import { insideRoot, projectPath, readWritten } from './instrumented-modules.js';
import concurrentCases from './jest-concurrent.cjs';
import type { StartedProgram } from './started-programs.js';
import startedWatch from './started-watch.cjs';

/** What `handOver` in `started-watch.cts` writes for one run of a test file: each start's stack as text, and its program's absolute path. */
interface Written {
  readonly file: string;
  readonly started: ReadonlyArray<{ readonly stack: string; readonly program: string | null }>;
}

/**
 * What a run's test files started, by repository path, from what their workers
 * wrote: the starts of every run of a file, by whichever project. A file no
 * worker wrote for has no entry, and neither has one of `pages`, which ran in a
 * page: its runner's server may start a program for it, and nobody watches that.
 */
export async function startedByPath(runDirectory: string, root: string, pages: readonly string[] = []): Promise<ReadonlyMap<string, readonly StartedProgram[]>> {
  const byPath = new Map<string, StartedProgram[]>();
  const from = physical(root);
  const named = (file: string): string | undefined => insideRoot(from, file) ? projectPath(from, file) : undefined;
  for (const bytes of await readWritten(startedWatch.startedDirectory(runDirectory))) {
    const { file, started } = JSON.parse(bytes.toString('utf8')) as Written;
    const test = projectPath(root, file);
    byPath.set(test, [...byPath.get(test) ?? [], ...started.map(({ stack, program }) => ({
      // The nearest repository module on the stack, or the test file where the stack holds none.
      caller: repositoryFrame(stack, from)?.file ?? named(physical(file)) ?? file,
      program: program === null ? null : named(physical(program)) ?? null,
    }))]);
  }
  for (const page of pages) byPath.delete(page);
  return byPath;
}

/** Each test with what it started. One with no entry keeps the answer it has, or none. */
export function withStarted(tests: readonly CoverageTest[], started: ReadonlyMap<string, readonly StartedProgram[]>): CoverageTest[] {
  return tests.map((test) => {
    const startedPrograms = started.get(test.file);
    return startedPrograms === undefined ? test : { ...test, startedPrograms };
  });
}

/** Remove a run's directory, and what its workers write beside it. */
export async function removeRunDirectory(runDirectory: string): Promise<void> {
  await Promise.all([runDirectory, concurrentCases.concurrentDirectory(runDirectory), startedWatch.startedDirectory(runDirectory)]
    .map((directory) => rm(directory, { recursive: true, force: true })));
}
