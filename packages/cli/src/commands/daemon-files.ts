/** The files `variance daemon` keeps beside the index: its hold on the checkout, and the questions left there. */

// compass: variance-authority.reach.source-index

import { closeSync, constants, fstatSync, openSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { daemonPlaces, daemonRuns, holdFile, type HeldFile, type Question } from '@variance-authority/sense/source-index';

/** This process's hold on a checkout, or its wait for one. */
export interface Claim {
  /**
   * Take the checkout or keep it, and say how it stands. `again`: it was taken now, or the
   * daemon's files were deleted and are written anew. `away`: the folder of the index was
   * deleted, and the daemon may not make it. `taken`: another daemon has the checkout.
   * `gone`: the checkout itself was deleted.
   */
  keep(): 'kept' | 'away' | 'again' | 'taken' | 'gone';
  release(): void;
}

/**
 * The checkout at `root`, not taken until the first `keep`.
 *
 * A checkout being deleted loses the folder of the index before the rest, and a folder made there again stops the
 * deletion. So one deleted in the checkout is left to others: to whoever makes it, such as `variance index`, or makes
 * the folder it was in anew, as an install does `node_modules`. Nothing else in the daemon makes that folder.
 */
export function claim(index: string, root: string): Claim {
  const { hold, runs, questions, sources, selections } = daemonPlaces(index);
  const [top] = relative(root, dirname(index)).split(sep);
  const outside = top === '..' || isAbsolute(top!);
  const made = (): string | undefined => {
    const stat = statSync(join(root, top!), { throwIfNoEntry: false });
    return stat && `${stat.ino} ${stat.birthtimeMs}`;
  };
  /** Make `folder`: in the checkout one level at a time, so what was deleted since it was looked at is refused by the system and not made again. */
  const make = (folder: string): void => {
    if (outside) return void mkdirSync(folder, { recursive: true });
    let at = existsSync(dirname(folder)) ? dirname(folder) : root;
    for (const name of relative(at, folder).split(sep)) {
      at = join(at, name);
      try {
        mkdirSync(at);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
  };
  const take = (): HeldFile | undefined => {
    for (const folder of [questions, sources, selections]) make(folder);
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
  let held: HeldFile | undefined;
  // The first folder on the way to the index, as it was when this process last made its own there.
  let before: string | undefined;
  let tried = false;
  const release = (): void => { held?.release(); held = undefined; };
  return {
    keep: () => {
      if (!existsSync(root)) return 'gone';
      if (tried && !outside && !existsSync(dirname(index)) && [undefined, before].includes(made())) return 'away';
      const holder = held?.holder();
      if (holder === 'another') return 'taken';
      if (holder === 'this' && [hold, runs, questions, sources, selections].every((path) => existsSync(path))) return 'kept';
      // A held file went with the cache, so what is held is no longer what another daemon would find.
      release();
      tried = true;
      try {
        held = take();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        before = made();
        return existsSync(root) ? 'away' : 'gone';
      }
      before = made();
      return held === undefined ? 'taken' : 'again';
    },
    release,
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
