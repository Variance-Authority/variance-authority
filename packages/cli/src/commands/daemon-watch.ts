/**
 * What tells the daemon that a file moved: the Watchman that already watches the
 * checkout, and otherwise the operating system. No Watchman is started and none
 * is given a watch.
 */

// compass: variance-authority.reach.source-index

import { gitState, watchmanMoved, watchmanSettled, watchQuestions, watchTree, watchWorktreeQuestions, type TreeTold, type TreeWatch } from '@variance-authority/sense/source-index';
import { questionsAt, worktreeQuestionsAt } from './daemon-files.js';
import { questions } from './daemon.js';

/** Paths that moved, from the watched root, or undefined when the watcher cannot say which. */
export type Moved = (paths: readonly string[] | undefined) => void;

export interface Heard {
  readonly moved: Moved;
  /** Somebody asked, and every change made before the question has been told. Once for each question. */
  readonly asked: (question: string) => void;
  /** A selector asked for a working tree comparison. */
  readonly capture: (question: string) => void;
}

export interface Watcher {
  readonly by: 'watchman' | 'system';
  /** Called every second: finds what was missed. `again` when the folder of questions was made anew. */
  beat(again: boolean): void;
  close(): void;
}

interface Watchman {
  /** Resolves once every change made before the call has been told. */
  settled(): Promise<void>;
  /** Called every second, because it does not tell by itself. */
  beat(): void;
  close(): void;
}

/**
 * Hear the checkout at `root`, and the questions beside `index`. An index of one folder of a repository, `partial`,
 * holds what that folder imports from beside it, where no watch of the folder reaches.
 */
export async function hearTree(root: string, index: string, { partial }: Pick<GitHeard, 'partial'>, heard: Heard, say: (line: string) => void): Promise<Watcher> {
  const known = questions();
  const captures = questions();
  let closed = false;
  let teller: Watchman | undefined;
  // From the loss of Watchman until the system's own watch is set, nobody says what moved.
  let unwatched = false;

  const ask = (question: string): void => {
    if (unwatched || partial) heard.moved(undefined);
    heard.asked(question);
  };
  const hear = (question: string): void => {
    if (!known.first(question)) return;
    if (teller === undefined) ask(question);
    else void teller.settled().then(() => ask(question));
  };
  // The system tells the questions in order with the edits. Watchman may be told to ignore their folder, so beside it
  // the system tells the questions alone and `settled` puts the edits first.
  const tell = (told: TreeTold): void => {
    if (closed) return;
    if (told.said !== undefined) say(`Every question updates the index: ${told.said}. Watchman, once it watches this checkout, says what moved instead`);
    if (told.files?.length !== 0) heard.moved(told.files);
    for (const question of told.asked) hear(question);
  };

  teller = await watchman(root, index, heard.moved, () => {
    say('Watchman is gone; the operating system says what moved from here on');
    teller = undefined;
    unwatched = true;
    const alone = tree;
    tree = watchTree(root, index, tell);
    tree.then(() => {
      unwatched = false;
      // What moved until it was set.
      heard.moved(undefined);
    }, (error: unknown) => say(String(error)));
    onTree(alone, (watch) => watch.close());
  });
  const by = teller === undefined ? 'system' : 'watchman';
  let tree = teller === undefined ? watchTree(root, index, tell) : watchQuestions(index, tell);
  const capture = (question: string): void => { if (!closed && captures.first(question)) heard.capture(question); };
  const captureAt = (): Promise<TreeWatch | undefined> =>
    partial ? Promise.resolve(undefined) : watchWorktreeQuestions(root, index, ({ asked }) => { for (const question of asked) capture(question); });
  let mailbox: TreeWatch | undefined;
  let opening = captureAt();
  const ready = (pending: Promise<TreeWatch | undefined>): Promise<void> => pending.then((next) => {
    if (closed || opening !== pending) next?.close();
    else mailbox = next;
  });
  try {
    await Promise.all([tree, ready(opening)]);
    for (const question of questionsAt(index)) hear(question);
    if (mailbox !== undefined) for (const question of worktreeQuestionsAt(index)) capture(question);
  } catch (error) {
    closed = true;
    teller?.close();
    onTree(tree, (watch) => watch.close());
    mailbox?.close();
    throw error;
  }

  return {
    by,
    beat: (again) => {
      teller?.beat();
      if (again) {
        onTree(tree, (watch) => watch.again());
        mailbox?.close();
        mailbox = undefined;
        opening = captureAt();
        void ready(opening).catch((error: unknown) => say(String(error)));
      }
      const missed = known.missed(questionsAt(index));
      if (missed.length > 0) {
        onTree(tree, (watch) => watch.again());
        heard.moved(undefined);
      }
      for (const question of missed) hear(question);
      if (mailbox !== undefined) for (const question of captures.missed(worktreeQuestionsAt(index))) capture(question);
    },
    close: () => {
      closed = true;
      teller?.close();
      onTree(tree, (watch) => watch.close());
      mailbox?.close();
    },
  };
}

/** What git reads before it lists the checkout at `root`. */
export interface GitHeard {
  /** Whether the checkout is one folder of a repository. */
  readonly partial: boolean;
  /** Whether git is rewriting the checkout now. */
  busy(): boolean;
  /** Tells that something moved, when it did since the last comparison. What git could not read counts as moved. */
  compared(): Promise<void>;
}

export async function hearGit(root: string, moved: Moved): Promise<GitHeard> {
  let state = await gitState(root);
  const repository = state !== undefined;
  return {
    partial: state?.partial === true,
    busy: () => state?.busy() === true,
    compared: async () => {
      if (!repository || state?.moved() === false) return;
      state = await gitState(root);
      moved(undefined);
    },
  };
}

/** A watch that could not be set was said when it failed. */
function onTree(tree: Promise<TreeWatch>, then: (watch: TreeWatch) => void): void {
  tree.then(then, () => undefined);
}

/** Undefined when no server runs here, or none of its watches holds all of `root`. */
async function watchman(root: string, index: string, moved: Moved, lost: () => void): Promise<Watchman | undefined> {
  let clock = (await watchmanMoved(root, index, undefined))?.clock;
  if (clock === undefined) return undefined;
  let closed = false;
  let pending = 0;
  // One at a time, because each asks from the clock the one before it was given.
  let polls = Promise.resolve();
  const poll = (ask: typeof watchmanSettled): Promise<void> => {
    pending += 1;
    polls = polls.then(async () => {
      const told = closed || clock === undefined ? undefined : await ask(root, index, clock);
      pending -= 1;
      if (closed) return;
      if (told === undefined) {
        closed = true;
        return lost();
      }
      clock = told.clock;
      if (told.files?.length !== 0) moved(told.files);
    });
    return polls;
  };
  return {
    settled: () => poll(watchmanSettled),
    beat: () => { if (pending === 0) void poll(watchmanMoved); },
    close: () => { closed = true; },
  };
}
