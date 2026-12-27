/**
 * What tells the daemon that a file moved: the Watchman that already watches the
 * checkout, and otherwise the operating system. No Watchman is started and none
 * is given a watch.
 */

// compass: variance-authority.reach.source-index

import { gitState, watchmanMoved, watchmanSettled, watchQuestions, watchTree, type TreeTold, type TreeWatch } from '@variance-authority/sense/source-index';
import { questions } from './daemon.js';
import { questionsAt } from './daemon-files.js';

/** Paths that moved, from the watched root, or undefined when the watcher cannot say which. */
export type Moved = (paths: readonly string[] | undefined) => void;

export interface Heard {
  readonly moved: Moved;
  /** Somebody asked, and every change made before the question has been told. Once for each question. */
  readonly asked: (question: string) => void;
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

/** Hear the checkout at `root`, and the questions beside `index`. */
export async function hearTree(root: string, index: string, heard: Heard, say: (line: string) => void): Promise<Watcher> {
  const known = questions();
  let closed = false;
  let teller: Watchman | undefined;

  const hear = (question: string): void => {
    if (!known.first(question)) return;
    if (teller === undefined) heard.asked(question);
    else void teller.settled().then(() => heard.asked(question));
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
    // The question that found it gone is heard next, before the new watch is set.
    heard.moved(undefined);
    const alone = tree;
    tree = watchTree(root, index, tell);
    // What moved until it was set.
    tree.then(() => heard.moved(undefined), (error: unknown) => say(String(error)));
    onTree(alone, (watch) => watch.close());
  });
  const by = teller === undefined ? 'system' : 'watchman';
  let tree = teller === undefined ? watchTree(root, index, tell) : watchQuestions(index, tell);
  await tree;
  for (const question of questionsAt(index)) hear(question);

  return {
    by,
    beat: (again) => {
      teller?.beat();
      if (again) onTree(tree, (watch) => watch.again());
      const missed = known.missed(questionsAt(index));
      if (missed.length > 0) {
        onTree(tree, (watch) => watch.again());
        heard.moved(undefined);
        for (const question of missed) hear(question);
      }
    },
    close: () => { closed = true; teller?.close(); onTree(tree, (watch) => watch.close()); },
  };
}

/** What git reads before it lists the checkout at `root`. */
export interface GitHeard {
  /** The checkout's own git directory; undefined outside a repository. */
  readonly directory: string | undefined;
  /** Whether any of it moved since the last comparison. */
  moved(): boolean;
  /** The same, and compares with how it looks now from here on. What git could not read counts as moved. */
  compared(): Promise<boolean>;
}

export async function hearGit(root: string): Promise<GitHeard> {
  let state = await gitState(root);
  const directory = state?.directory;
  return {
    directory,
    moved: () => state?.moved() === true,
    compared: async () => {
      if (directory === undefined || state?.moved() === false) return false;
      state = await gitState(root);
      return true;
    },
  };
}

/** Git lists every tracked file each time it is asked, so it is asked about this many paths first, and about the rest together only when it ignores all of these. */
const SLICE = 1_000;

/** Whether the index reads any of `paths`: one git does not ignore, or one the lexicon read, because a package may be linked from a folder git ignores. */
export async function indexReads(paths: readonly string[], ignored: (paths: readonly string[]) => Promise<boolean>, lexicon: () => Promise<boolean>): Promise<boolean> {
  for (const some of [paths.slice(0, SLICE), paths.slice(SLICE)]) if (some.length > 0 && !await ignored(some)) return true;
  return lexicon();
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
