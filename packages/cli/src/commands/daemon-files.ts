/** The files `variance daemon` keeps beside the index: its hold on the checkout, and the questions left there. */

// compass: variance-authority.reach.source-index

import { closeSync, constants, fstatSync, openSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { daemonPlaces, daemonRuns, holdFile, type HeldFile, type Question } from '@variance-authority/sense/source-index';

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
  const { hold, runs, questions, sources, selections } = daemonPlaces(index);
  const take = (): HeldFile | undefined => {
    for (const folder of [questions, sources, selections]) mkdirSync(folder, { recursive: true });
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
      if (holder === 'this' && [hold, runs, questions, sources, selections].every((path) => existsSync(path))) return 'kept';
      // A held file went with the cache, so what is held is no longer what another daemon would find.
      held?.release();
      held = take();
      return held === undefined ? 'taken' : 'again';
    },
    release: () => held?.release(),
  };
}

/** The questions left beside the index: every file there is one that still waits. */
export function questionsAt(index: string): readonly Question[] {
  return (['index', 'source', 'selection'] as const).flatMap((kind) => readdirSync(folderOf(index, kind)).map((name) => ({ kind, name })));
}

function folderOf(index: string, kind: Question['kind']): string {
  const { questions, sources, selections } = daemonPlaces(index);
  return { index: questions, source: sources, selection: selections }[kind];
}

/** Let a question go: its file away. */
export function letGo(index: string, question: Question): void {
  rmSync(join(folderOf(index, question.kind), question.name), { force: true });
}

/** Say in a question's file that the update failed. Whoever asked reads a file taken away as a current index, so where nothing can be written the error stands. */
export function sayFailed(index: string, question: Question): void {
  write(join(folderOf(index, question.kind), question.name), 'failed\n');
}

/** Give a test run the `list` of what changed. Where it cannot be written the question is taken away, and the run asks git itself. */
export function giveList(index: string, question: Question, list: string): void {
  const path = join(folderOf(index, question.kind), question.name);
  try {
    write(path, list);
  } catch {
    rmSync(path, { recursive: true, force: true });
  }
}

/** Write in the question at `path`. Never made here: the question that wrote it may have given up and taken it away. */
function write(path: string, text: string): void {
  let fd: number;
  try {
    fd = openSync(path, constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  try {
    const file = fstatSync(fd);
    if (file.isFile() && file.nlink === 1 && file.size === 0) writeFileSync(fd, text);
  } finally {
    closeSync(fd);
  }
}
