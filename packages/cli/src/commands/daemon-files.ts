/** The files `variance daemon` keeps beside the index: its hold on the checkout, and the questions left there. */

// compass: variance-authority.reach.source-index

import { closeSync, constants, fstatSync, openSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { daemonPlaces, daemonRuns, holdFile, type HeldFile } from '@variance-authority/sense/source-index';
import { kindOf } from './daemon.js';

/** This process's hold on a checkout. */
export interface Claim {
  /**
   * Whether this process still keeps the checkout. `again`: the cache was deleted with
   * the daemon's files, and they are written anew. `taken`: another daemon has it
   * since. `gone`: the checkout itself was deleted.
   */
  keep(): 'kept' | 'again' | 'taken' | 'gone';
  release(): void;
}

/** Take the checkout at `root` for this process; undefined while another daemon keeps it. */
export function claim(index: string, root: string): Claim | undefined {
  const { hold, runs, questions } = daemonPlaces(index);
  const take = (): HeldFile | undefined => {
    mkdirSync(questions, { recursive: true });
    const checkout = holdFile(hold);
    if (checkout === undefined) return undefined;
    try {
      const found = daemonRuns(index);
      return { holder: () => checkout.holder(), release: () => { found.release(); checkout.release(); } };
    } catch (error) {
      checkout.release();
      throw error;
    }
  };
  let held = take();
  if (held === undefined) return undefined;
  return {
    keep: () => {
      if (!existsSync(root)) return 'gone';
      const holder = held?.holder();
      if (holder === 'another') return 'taken';
      if (holder === 'this' && existsSync(hold) && existsSync(runs) && existsSync(questions)) return 'kept';
      // A held file went with the cache, so what is held is no longer what another daemon would find.
      held?.release();
      held = take();
      return held === undefined ? 'taken' : 'again';
    },
    release: () => held?.release(),
  };
}

/** The questions left beside the index: every file there is one that still waits. */
export function questionsAt(index: string): readonly string[] {
  return readdirSync(daemonPlaces(index).questions);
}

/** Let a question go: its file away, or written in when the update failed. */
export function answer(index: string, question: string, updated: boolean, changes?: string): void {
  const path = join(daemonPlaces(index).questions, question);
  if (updated && changes === undefined) return rmSync(path, { force: true });
  try {
    // Never made here: the question that wrote it may have given up and taken it away.
    const fd = openSync(path, constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const file = fstatSync(fd);
      if (file.isFile() && file.nlink === 1 && file.size === 0) writeFileSync(fd, updated ? changes! : 'failed\n');
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    // Taken away, a question for the changed paths has no list, and whoever asked reads them itself. Any other question
    // taken away is an index that is current, so there the error stands.
    if (kindOf(question) === 'index') throw error;
    rmSync(path, { recursive: true, force: true });
  }
}
