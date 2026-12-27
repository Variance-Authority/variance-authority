// compass: variance-authority.reach.questions

import { daemonCaughtUp } from '@variance-authority/sense/source-index';
import { madeBefore, type CaughtUp } from './caught-up.js';

/** Why an answer comes from an older reading than the one the daemon published. */
export const CACHE_GONE = 'the cache was deleted before it was read';
export const UNREADABLE = 'the index could not be read again';

/** What a server's answers say of their age while `variance daemon` keeps the index they are read from. */
export interface KeptCurrent {
  /** Have the daemon bring the index up to the question being answered; without one, nothing is waited for. */
  ask(): Promise<void>;
  /** The index the daemon left could not be read, for the reason `why`, so the answer comes from an older reading. */
  unread(why: string): void;
  /**
   * What the answer says of the changes made before this question: `false` when the daemon had the index hold them
   * all, and why it may miss some when the daemon could not. Undefined without a daemon, and where the server
   * compares its reading with the checkout itself.
   */
  unseen(): string | false | undefined;
  /** Whether, or why, a refusal read from the generation dated `at` may miss a change made before the question that began at `started`. */
  outdated(again: CaughtUp<unknown> | undefined, at: string | undefined, started: number): string | boolean;
}

/** One for each server that holds a reading across questions; `justAnswer` is a server that does not compare it with the checkout itself. */
export function keptCurrent(index: string, justAnswer: boolean): KeptCurrent {
  let unseen: string | false | undefined;
  return {
    ask: async () => {
      let why: string | undefined;
      const current = await daemonCaughtUp(index, (text) => {
        process.stderr.write(text);
        why = text.replace(/^variance: /u, '').trim();
      });
      unseen = current === true ? false : why;
    },
    unread: (why) => { if (unseen !== undefined) unseen = why; },
    unseen: () => justAnswer || unseen === false ? unseen : undefined,
    outdated: (again, at, started) => {
      if (unseen === false) return false;
      return justAnswer ? unseen ?? true : again === undefined && madeBefore(at, started);
    },
  };
}
