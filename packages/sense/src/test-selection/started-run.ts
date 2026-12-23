// compass: variance-authority.acquisition.suite-observation
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { sep } from 'node:path';
import { physical } from '../physical.js';
import { repositoryFrame } from './attempts-record.js';
import type { CoverageTest } from './coverage.js';
import { insideRoot, projectPath } from './instrumented-modules.js';
import type { StartedProgram, StartedPrograms } from './started-programs.js';
import startedWatch from './started-watch.cjs';

/** A start as the watch hands it over. */
type SeenStart = ReturnType<typeof startedWatch.drain>[number];

/**
 * What a run's test files started, by repository path, from what their workers wrote.
 *
 * `pages` are the files that ran in a page, which can start no program: none, unless
 * another project ran the same file in a worker. What a server command of the
 * page's starts belongs to the runner's own process, and is not seen.
 */
export function startedByPath(runDirectory: string, root: string, pages: readonly string[] = []): ReadonlyMap<string, readonly StartedProgram[]> {
  const byPath = new Map<string, readonly StartedProgram[]>(pages.map((file) => [file, []]));
  const named = startNames(root);
  const directory = startedWatch.startedDirectory(runDirectory);
  const watched = new Set<string>();
  for (const entry of existsSync(directory) ? readdirSync(directory) : []) {
    const { file, started } = JSON.parse(readFileSync(`${directory}/${entry}`, 'utf8')) as { file: string; started: SeenStart[] };
    const test = projectPath(root, file);
    // Two projects that ran one file add up.
    byPath.set(test, [...(watched.has(test) ? byPath.get(test) ?? [] : []), ...started.map((start) => named(start, file))]);
    watched.add(test);
  }
  return byPath;
}

/**
 * Names a start as a record does, by paths of `root`: see `StartedProgram`. The
 * caller is the nearest repository module on the stack, or the test file where
 * the stack holds none.
 */
function startNames(root: string): (start: SeenStart, testFile: string) => StartedProgram {
  const from = physical(root);
  const named = (file: string): string | undefined => insideRoot(from, file) ? projectPath(from, file) : undefined;
  return ({ stack, program }, testFile) => ({
    caller: repositoryFrame(stack, from)?.file ?? named(physical(testFile)) ?? testFile,
    program: program === null ? null : installedName(program) ?? named(physical(program)) ?? null,
  });
}

/** An installed program by its path from the innermost `node_modules`, wherever that is on this machine. */
function installedName(program: string): string | undefined {
  const spelled = program.split(sep).join('/');
  const installed = spelled.lastIndexOf('/node_modules/');
  return installed === -1 ? undefined : spelled.slice(installed + 1);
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
  const seen = startedWatch.drain(WORKER);
  const named = startNames(root);
  return (testFile) => seen.map((start) => named(start, testFile));
}
