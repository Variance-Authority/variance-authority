/** The files `variance daemon` keeps beside the index: its hold on the checkout, and the questions left there. */

// compass: variance-authority.reach.source-index

import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, rmSync, writeFileSync, type Stats } from 'node:fs';
import { dirname, join } from 'node:path';
import { daemonPlaces, daemonRuns, holdFile, type HeldFile, type PreparedWorktree } from '@variance-authority/sense/source-index';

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

/** The optional capture mailbox. Selectors compare locally when it is unavailable. */
export function worktreeQuestionsAt(index: string): readonly string[] {
  try {
    return readdirSync(daemonPlaces(index).worktrees);
  } catch {
    return [];
  }
}

/** Let a question go: its file away, or written in when the update failed. */
export function answer(index: string, question: string, updated: boolean): void {
  const path = join(daemonPlaces(index).questions, question);
  if (updated) return rmSync(path, { force: true });
  try {
    // Never made here: the question that wrote it may have given up and taken it away.
    writeFileSync(path, 'failed\n', { flag: 'r+' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}

function worktreeQuestionPath(index: string, question: string): string | undefined {
  const { worktrees } = daemonPlaces(index);
  const path = join(worktrees, question);
  return dirname(path) === worktrees ? path : undefined;
}

function unanswered(file: Stats | undefined): boolean {
  return file !== undefined && file.isFile() && file.nlink === 1 && file.size === 0;
}

/** An unanswered request still present when the daemon starts its batch. */
export function worktreePending(index: string, question: string): boolean {
  const path = worktreeQuestionPath(index, question);
  if (path === undefined) return false;
  try {
    return unanswered(lstatSync(path, { throwIfNoEntry: false }));
  } catch {
    return false;
  }
}

/** Reply in the inode the caller created. A cancellation unlinks it even if the answer is still being written. */
export function worktreeAnswer(index: string, question: string, found: Pick<PreparedWorktree, 'marker' | 'store' | 'tree'> | undefined): void {
  const path = worktreeQuestionPath(index, question);
  if (path === undefined || constants.O_NOFOLLOW === undefined) return;
  try {
    const fd = openSync(path, constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (unanswered(fstatSync(fd))) writeFileSync(fd, JSON.stringify(found === undefined ? null : { marker: found.marker, capture: found.store, tree: found.tree }));
    } finally {
      closeSync(fd);
    }
  } catch {
    // Gone, replaced, or inaccessible. The caller still has its own deadline.
  }
}
