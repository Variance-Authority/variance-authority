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

/** Publish the same cycle for the workers and for the fold that lands their record. */
function writeStoryRun(runDirectory: string, storyRun: string): void {
  const file = storyRunFile(runDirectory);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (pending.size === 0) process.once('exit', clearPending);
  pending.add(file);
  fs.writeFileSync(file, storyRun, 'utf8');
}

/** The cycle stamped beside the journals, absent for a run without a stamp. */
function storyRunOf(runDirectory: string | undefined): string | undefined {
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

export = { newRunId, storyRunFile, storyRunOf, takeStoryRun, writeStoryRun };
