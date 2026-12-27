/** The files `variance daemon` keeps beside the index: its hold on the checkout, and the questions left there. */

// compass: variance-authority.reach.source-index

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { daemonPlaces, holdFile } from '@variance-authority/sense/source-index';

/** How often a held checkout is asked for again before it counts as another daemon's. */
const TRIES = 5;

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
  const { hold, questions } = daemonPlaces(index);
  const take = (): ReturnType<typeof holdFile> => {
    mkdirSync(questions, { recursive: true });
    // A question asks for the same file for a moment, to learn that no daemon has it.
    for (let left = TRIES; ; left -= 1) {
      const held = holdFile(hold);
      if (held !== undefined || left === 0) return held;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
    }
  };
  let held = take();
  if (held === undefined) return undefined;
  return {
    keep: () => {
      if (!existsSync(root)) return 'gone';
      try {
        const holder = JSON.parse(readFileSync(`${hold}.holder`, 'utf8')) as { readonly pid: number };
        if (holder.pid !== process.pid) return 'taken';
        if (existsSync(hold) && existsSync(questions)) return 'kept';
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      // The held file went with the cache, so what is held is no longer what another daemon would find.
      held?.release();
      held = take();
      return held === undefined ? 'taken' : 'again';
    },
    release: () => held?.release(),
  };
}

/** The questions left beside the index: every file whose name says it still waits. */
export function questionsAt(index: string): readonly string[] {
  return readdirSync(daemonPlaces(index).questions).filter((name) => name.endsWith('.ask'));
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
