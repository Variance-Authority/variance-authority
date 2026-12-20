// compass: variance-authority.reach.story
import crypto = require('node:crypto');
import fs = require('node:fs');
import path = require('node:path');

/** An opaque ID for one recording cycle, whether or not its workers tape stories. */
function newRunId(): string {
  return `${process.pid}-${crypto.randomUUID()}`;
}

/** Beside the journals, which the fold reads by taking every file in their directory. */
function storyRunFile(runDirectory: string): string {
  return `${runDirectory}-story-run`;
}

const pending = new Set<string>();

// A runner can exit before it calls the fold that normally takes its stamp.
function clearPending(): void {
  for (const file of pending) fs.rmSync(file, { force: true });
}

/**
 * Publish the same cycle for the workers and for the fold that lands their
 * record, and, on its second line, whether the workers name a page's node by
 * its text, when the suite's kind switched it.
 */
function writeStoryRun(runDirectory: string, storyRun: string, nodeText?: boolean): void {
  const file = storyRunFile(runDirectory);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (pending.size === 0) process.once('exit', clearPending);
  pending.add(file);
  fs.writeFileSync(file, nodeText === undefined ? storyRun : `${storyRun}\n${nodeText ? 'on' : 'off'}`, 'utf8');
}

/** The cycle stamped beside the journals, absent for a run without a stamp. */
function storyRunOf(runDirectory: string | undefined): string | undefined {
  return stampOf(runDirectory)?.split('\n')[0];
}

/** Whether the stamp switches naming a node by its text on or off; undefined leaves the watch its default. */
function nodeTextOf(runDirectory: string | undefined): boolean | undefined {
  const switched = stampOf(runDirectory)?.split('\n')[1];
  return switched === undefined ? undefined : switched === 'on';
}

function stampOf(runDirectory: string | undefined): string | undefined {
  if (runDirectory === undefined) return undefined;
  try {
    return fs.readFileSync(storyRunFile(runDirectory), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return undefined;
  }
}

/** Read and remove the stamp when no worker can open another story for this cycle. */
function takeStoryRun(runDirectory: string): string | undefined {
  const storyRun = storyRunOf(runDirectory);
  const file = storyRunFile(runDirectory);
  fs.rmSync(file, { force: true });
  pending.delete(file);
  if (pending.size === 0) process.off('exit', clearPending);
  return storyRun;
}

export = { newRunId, nodeTextOf, storyRunFile, storyRunOf, takeStoryRun, writeStoryRun };
