// compass: variance-authority.reach.crossings
/**
 * The started programs of a runner that gives one process several test files, in
 * turn: Playwright's worker. Every file it answers for is given all the process
 * started, whenever it did: a worker's fixture or a module may start, for one
 * file or at the worker's end, the program another one asks something of.
 */
import { randomUUID } from 'node:crypto';
import startedCommand from './started-command.cjs';
import startedWatch from './started-watch.cjs';

/**
 * Watch what this process starts, for the run staged in `stage`, from here to
 * its end. Asked again it changes nothing: a test file may load the
 * configuration that asked, after a start this run has yet to be told of.
 */
export function watchStarted(stage: string): void {
  if (!startedWatch.watches(stage)) startedWatch.install(stage, startedCommand.programOf);
}

/** An attempt at a test ended: answer for the files it was of, the one that declares the test first. */
export function answerStarted(stage: string, ...testFiles: readonly string[]): void {
  startedWatch.handOver(stage, randomUUID(), ...testFiles);
}
