// compass: variance-authority.reach.questions

import { daemonCaughtUp } from '@variance-authority/sense/source-index';
import { madeBefore, type CaughtUp } from './caught-up.js';

/** What a server's answers say of their age while `variance daemon` keeps the index they are read from. */
export interface KeptCurrent {
  /** Have the daemon bring the index up to the question being answered; without one, nothing is waited for. */
  ask(): Promise<void>;
  /** The index could not be read again, so the answer comes from an older reading. */
  unread(): void;
  /** Whether an answer comes from an index nothing compared with the checkout. */
  uncompared(): boolean;
  /** Whether a refusal, read from the generation dated `at`, may miss a change made before the question that began at `started`. */
  outdated(again: CaughtUp<unknown> | undefined, at: string | undefined, started: number): boolean;
}

/** One for each server that holds a reading across questions; `justAnswer` is a server that does not compare it with the checkout itself. */
export function keptCurrent(index: string, justAnswer: boolean): KeptCurrent {
  let current = false;
  return {
    ask: async () => { current = await daemonCaughtUp(index, (text) => process.stderr.write(text)); },
    unread: () => { current = false; },
    uncompared: () => justAnswer && !current,
    outdated: (again, at, started) => !current && (justAnswer || (again === undefined && madeBefore(at, started))),
  };
}
