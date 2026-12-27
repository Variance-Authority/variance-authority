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

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { askedPath, daemonAlive, daemonPath } from '@variance-authority/sense/source-index';

/** How long the checkout is quiet before an update nobody asked for. */
const PAUSE = 300;
/** An update nobody asked for is followed by this many times its own length of rest: a tenth of the time at most. */
const REST = 9;
/** A claim on a dead daemon's file is held for one removal, so one this old was left behind. */
const CLAIM_STALE = 5_000;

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
  let stopped = false;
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
    if (running || stopped) return;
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
    stop: () => { stopped = true; clearTimeout(timer); },
  };
}

/** Take the checkout for this process, or false when a daemon already keeps it. */
export function claim(index: string): boolean {
  const path = daemonPath(index);
  mkdirSync(askedPath(index), { recursive: true });
  // Looked at before it is judged, so what is taken away is the file that was judged.
  const left = statSync(path, { throwIfNoEntry: false });
  if (daemonAlive(index) || (left !== undefined && !takeAway(path, left.mtimeMs))) return false;
  try {
    writeFileSync(path, `${process.pid}\n`, { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
  return true;
}

/**
 * Take a dead daemon's file away, unless another took its place since it was
 * `seen`; false when another process is taking it. Two daemons that start at once
 * both judge the same file dead, and the slower one would remove the file the
 * faster one had just written. So the removal is claimed first, by a folder named
 * for the time that was judged.
 */
function takeAway(path: string, seen: number): boolean {
  const claimed = `${path}.${seen}`;
  try {
    mkdirSync(claimed);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    // Whoever made it may have died with it, so the next daemon to start is not refused for it.
    const made = statSync(claimed, { throwIfNoEntry: false });
    if (made !== undefined && Date.now() - made.mtimeMs > CLAIM_STALE) rmSync(claimed, { recursive: true, force: true });
    return false;
  }
  try {
    if (statSync(path, { throwIfNoEntry: false })?.mtimeMs === seen) rmSync(path, { force: true });
    return true;
  } finally {
    rmdirSync(claimed);
  }
}

/**
 * Say this process still keeps the checkout at `root`: `false` when another daemon
 * took it, as after a machine slept, `'again'` when the cache was deleted, and its
 * files with it, so they were written anew, and `'gone'` when the checkout was.
 */
export function keep(index: string, root: string): boolean | 'again' | 'gone' {
  if (!existsSync(root)) return 'gone';
  const path = daemonPath(index);
  try {
    if (!keeps(index)) return false;
    const now = new Date();
    utimesSync(path, now, now);
    // `keep` is asked for the questions next, so their folder has to be there too.
    questionsAt(index);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    mkdirSync(askedPath(index), { recursive: true });
    writeFileSync(path, `${process.pid}\n`);
    return 'again';
  }
}

/** Take this process's file away, and leave one that another daemon wrote. */
export function release(index: string): void {
  try {
    if (keeps(index)) rmSync(daemonPath(index), { force: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

const keeps = (index: string): boolean => readFileSync(daemonPath(index), 'utf8') === `${process.pid}\n`;

/** The questions left beside the index: every file whose name says it still waits. */
export function questionsAt(index: string): readonly string[] {
  return readdirSync(askedPath(index)).filter((name) => name.endsWith('.ask'));
}

/** Let a question go: its file away, or renamed when the update failed. */
export function answer(index: string, question: string, updated: boolean): void {
  const path = join(askedPath(index), question);
  if (updated) return rmSync(path, { force: true });
  try {
    renameSync(path, path.replace(/\.ask$/u, '.failed'));
  } catch (error) {
    // The question that wrote it gave up and took it away.
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
