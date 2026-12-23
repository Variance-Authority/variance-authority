// compass: variance-authority.reach.crossings
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { physical } from '../physical.js';
import { repositoryFrame } from './attempts-record.js';
import type { CoverageTest } from './coverage.js';
import { insideRoot, projectPath } from './instrumented-modules.js';
import { heldStarts, joinedStarts, type SaidStarts, type StartedProgram } from './started-programs.js';
import startedWatch from './started-watch.cjs';

/** A start as the watch hands it over. */
type SeenStart = NonNullable<ReturnType<typeof startedWatch.drain>>[number];

/** Say of a test file, where a watched one's starts are written, that its runner's process cannot be watched. */
export function writeUnwatchable(runDirectory: string, stamp: string, testFile: string): void {
  const directory = startedWatch.startedDirectory(runDirectory);
  mkdirSync(directory, { recursive: true });
  writeFileSync(`${directory}/${stamp}.json`, JSON.stringify({ file: testFile, started: 'unwatchable' }));
}

/**
 * What a run's test files started, by repository path, from what their workers wrote.
 *
 * Nobody watches `pages`, the files that ran in a page: its runner's server may
 * start a program for it. Every run of a file is joined, by whichever project.
 */
export function startedByPath(runDirectory: string, root: string, pages: readonly string[] = []): ReadonlyMap<string, SaidStarts> {
  const byPath = new Map<string, SaidStarts>(pages.map((file) => [file, 'unwatched']));
  const named = startNames(root);
  const directory = startedWatch.startedDirectory(runDirectory);
  for (const entry of existsSync(directory) ? readdirSync(directory) : []) {
    const { file, started } = JSON.parse(readFileSync(`${directory}/${entry}`, 'utf8')) as { file: string; started: SeenStart[] | 'unwatchable' };
    const test = projectPath(root, file);
    const held = byPath.get(test);
    const said = started === 'unwatchable' ? started : started.map((start) => named(start, file));
    byPath.set(test, held === undefined ? said : joinedStarts(held, said));
  }
  return byPath;
}

/**
 * Names a start as a record does, by paths of `root`: see `StartedProgram`. The
 * caller is the nearest repository module on the stack, or the test file where
 * the stack holds none.
 */
export function startNames(root: string): (start: SeenStart, testFile: string) => StartedProgram {
  const from = physical(root);
  const named = (file: string): string | undefined => insideRoot(from, file) ? projectPath(from, file) : undefined;
  return ({ stack, program }, testFile) => ({
    caller: repositoryFrame(stack, from)?.file ?? named(physical(testFile)) ?? testFile,
    program: program === null ? null : named(physical(program)) ?? null,
  });
}

/** Each test with what it started; one nobody watched stays without. */
export function withStarted(tests: readonly CoverageTest[], started: ReadonlyMap<string, SaidStarts>): CoverageTest[] {
  return tests.map((test) => ({ ...test, ...heldStarts(started.get(test.file)) }));
}
