// compass: variance-authority.reach.crossings
import type { SaidStarts } from './started-programs.js';
import { startNames } from './started-run.js';
import startedCommand from './started-command.cjs';
import startedWatch from './started-watch.cjs';

/** Who watches a worker that runs many test files in one process, over all of them. */
const WORKER = 'worker';

/** Watch the Node programs this process starts from here. */
export function watchStarted(): void {
  startedWatch.install(WORKER, startedCommand.programOf);
}

/** Stop, and leave `child_process` as it was, where the runner turns out to record nothing. */
export function unwatchStarted(): void {
  startedWatch.end(WORKER);
}

/** Whether this process is watched now. */
export function watchesStarted(): boolean {
  return startedWatch.watches(WORKER);
}

/**
 * The Node programs this process started since the last call, and those still
 * running, as the test file it is asked for made them: that file is the caller
 * where the stack held no repository module.
 */
export function startedSince(root: string): (testFile: string) => SaidStarts {
  const seen = startedWatch.drain(WORKER);
  const named = startNames(root);
  return (testFile) => seen?.map((start) => named(start, testFile)) ?? 'unwatched';
}
