/** The files `variance daemon` keeps beside the index: its hold on the checkout, and the questions left there. */

// compass: variance-authority.reach.source-index

import { closeSync, constants, fstatSync, openSync, existsSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { daemonPlaces, daemonRuns, holdFile, makeCacheFolder, type HeldFile, type Question } from '@variance-authority/sense/source-index';

/** This process's hold on a checkout, or its wait for one. */
export interface Claim {
  /**
   * Take the checkout or keep it, and say how it stands. `again`: it was taken now, or the
   * daemon's files were deleted and are written anew. `away`: the folder of the index was
   * deleted, and the daemon may not make it. `taken`: another daemon has the checkout.
   * `gone`: the checkout itself was deleted.
   */
  keep(): 'kept' | 'away' | 'again' | 'taken' | 'gone';
  /** Whether every file the daemon made is still there. */
  whole(): boolean;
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
  const take = (below: string): HeldFile | undefined => {
    for (const folder of [questions, sources, selections]) makeCacheFolder(folder, below);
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
  const whole = (): boolean => [hold, runs, questions, sources, selections].every((path) => existsSync(path));
  const release = (): void => { held?.release(); held = undefined; };
  return {
    keep: () => {
      if (!existsSync(root)) return 'gone';
      // Looked at once: what is there now is what may not be made again if it is deleted meanwhile.
      const there = existsSync(dirname(index));
      if (tried && !outside && !there && [undefined, before].includes(made())) return 'away';
      const holder = held?.holder();
      if (holder === 'another') return 'taken';
      if (holder === 'this' && whole()) return 'kept';
      // A held file went with the cache, so what is held is no longer what another daemon would find.
      release();
      tried = true;
      const below = there ? dirname(index) : root;
      try {
        held = take(below);
      } catch (error) {
        if (existsSync(below)) throw error;
        before = made();
        return existsSync(root) ? 'away' : 'gone';
      }
      before = made();
      return held === undefined ? 'taken' : 'again';
    },
    whole,
    release,
  };
}

/** The questions left beside the index: every file there is one that still waits. */
export function questionsAt(index: string): readonly Question[] {
  return (['index', 'source', 'selection'] as const).flatMap((kind) => namesIn(folderOf(index, kind)).map((name) => ({ kind, name })));
}

/** The files in `folder`: none once it was deleted, which `keep` finds and answers. */
function namesIn(folder: string): string[] {
  try {
    return readdirSync(folder);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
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
