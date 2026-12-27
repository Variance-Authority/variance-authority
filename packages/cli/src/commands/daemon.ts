/**
 * `variance daemon`: keep one checkout's index current, and let questions wait for it.
 *
 * Three states. A change makes it dirty; a dirty checkout is updated, one update
 * at a time; a change that arrives meanwhile makes it dirty again.
 *
 *     idle --change--> dirty --pause and rest over, or somebody asks--> running --> idle or dirty
 *
 * An event says when to update, never what moved: the update asks git, or
 * Watchman, for that. So a thousand events and one cost the same, and an event
 * that names no file is as good as one that does.
 *
 * A question asks with a file. It writes one beside the index and waits until
 * the daemon removes it. The file is seen by the watcher that sees the edits, so
 * every edit made before the question was seen before it. A socket would not do:
 * an agent's sandbox refuses it, and lets the checkout be written.
 */

// compass: variance-authority.reach.source-index

import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { askedPath, daemonAlive, daemonPath } from '@variance-authority/sense/source-index';

/** How long the checkout is quiet before an update nobody asked for. */
const PAUSE = 300;
/** An update nobody asked for is followed by this many times its own length of rest: a tenth of the time at most. */
const REST = 9;

export interface Updates {
  /** Bring the index up to date; false when it could not be. */
  readonly update: () => Promise<boolean>;
  /** Git is in the middle of something: a checkout, a rebase step, a commit. */
  readonly gitBusy: () => boolean;
  /** Whether a question's update succeeded, once it has ended. */
  readonly answered: (question: string, updated: boolean) => void;
}

export interface Machine {
  changed(): void;
  asked(question: string): void;
  stop(): void;
}

/** The three states, and nothing about files, git or processes. */
export function machine({ update, gitBusy, answered }: Updates): Machine {
  let dirty = false;
  let running = false;
  let restUntil = 0;
  let timer: NodeJS.Timeout | undefined;
  let waiting: string[] = [];

  const run = async (): Promise<void> => {
    clearTimeout(timer);
    const questions = waiting;
    waiting = [];
    dirty = false;
    running = true;
    const started = Date.now();
    const updated = await update();
    running = false;
    restUntil = Date.now() + REST * (Date.now() - started);
    for (const question of questions) answered(question, updated);
    // A failed update is tried again when something moves or somebody asks, not over and over.
    const idle = !dirty && waiting.length === 0;
    dirty ||= !updated;
    if (updated || !idle) next();
  };

  const next = (): void => {
    if (running) return;
    if (!dirty) {
      // Nothing moved since the last update began, so a question that arrived during it is answered by it.
      for (const question of waiting.splice(0)) answered(question, true);
      return;
    }
    if (waiting.length > 0) return void run();
    clearTimeout(timer);
    timer = setTimeout(() => (gitBusy() ? next() : void run()), Math.max(PAUSE, restUntil - Date.now()));
  };

  return {
    changed: () => { dirty = true; next(); },
    asked: (question) => { waiting.push(question); next(); },
    stop: () => clearTimeout(timer),
  };
}

/** Take the checkout for this process, or false when a daemon already keeps it. */
export function claim(index: string): boolean {
  const path = daemonPath(index);
  mkdirSync(askedPath(index), { recursive: true });
  if (daemonAlive(index)) return false;
  rmSync(path, { force: true });
  try {
    writeFileSync(path, `${process.pid}\n`, { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
  return true;
}

/** Say the daemon is alive and call `each`, once a second; the returned function takes its file away. */
export function beat(index: string, each: () => void): () => void {
  const path = daemonPath(index);
  const timer = setInterval(() => {
    const now = new Date();
    utimesSync(path, now, now);
    each();
  }, 1_000);
  return () => {
    clearInterval(timer);
    rmSync(path, { force: true });
  };
}

/** The questions left beside the index: every file whose name says it still waits. */
export function questionsAt(index: string): readonly string[] {
  return readdirSync(askedPath(index)).filter((name) => name.endsWith('.ask'));
}

/** Let a question go: its file away, or renamed when the update failed. */
export function answer(index: string, question: string, updated: boolean): void {
  const path = join(askedPath(index), question);
  // The question that wrote it may have given up and taken it away.
  if (!existsSync(path)) return;
  if (updated) rmSync(path, { force: true });
  else renameSync(path, path.replace(/\.ask$/u, '.failed'));
}
