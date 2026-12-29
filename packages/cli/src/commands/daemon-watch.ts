/**
 * What tells the daemon that a file moved: the Watchman that already watches the
 * checkout, and otherwise the operating system. No Watchman is started and none
 * is given a watch.
 */

// compass: variance-authority.reach.source-index

import { lstat } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { statChanges } from '@variance-authority/sense/checkout';
import { gitState, watchmanMoved, watchmanSettled, watchQuestions, watchTree, type TreeTold, type TreeWatch } from '@variance-authority/sense/source-index';
import { questionsAt } from './daemon-files.js';
import { questions } from './daemon.js';

/** Paths that moved, from the watched root, or undefined when the watcher cannot say which. */
export type Moved = (paths: readonly string[] | undefined) => void;

export interface Heard {
  readonly moved: Moved;
  /** A filesystem event woke Watchman, which has yet to confirm the names. */
  readonly woke: () => void;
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
  /** A filesystem event arrived. Ask without waiting for the next beat. */
  wake(): void;
  close(): void;
}

/**
 * Hear the checkout at `root`, and the questions beside `index`. An index of one folder of a repository, `partial`,
 * holds what that folder imports from beside it, where no watch of the folder reaches.
 */
export async function hearTree(root: string, index: string, { partial }: Pick<GitHeard, 'partial'>, heard: Heard, say: (line: string) => void): Promise<Watcher> {
  const known = questions();
  // A recursive FSEvents watch is cheap on macOS and wakes the existing Watchman query.
  const wakeWatchman = process.platform === 'darwin';
  const cache = relative(root, dirname(index));
  // What an update writes beside the index is no edit. Heard as one, it would take back the answer given while the
  // update runs. Watchman is asked without that folder.
  const edits = (files: readonly string[]): readonly string[] =>
    cache === '' ? files : files.filter((path) => path !== cache && !path.startsWith(cache + '/'));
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
    const files = told.files && edits(told.files);
    if (teller === undefined) {
      if (told.said !== undefined) say(`Every question updates the index: ${told.said}. Watchman, once it watches this checkout, says what moved instead`);
      if (files?.length !== 0) heard.moved(files);
    } else if (files === undefined || files.some((path) => path !== '.git' && !path.startsWith('.git/'))) {
      heard.woke();
      if (told.asked.length === 0) teller.wake();
    }
    for (const question of told.asked) hear(question);
  };

  teller = await watchman(root, index, heard.moved, () => {
    say('Watchman is gone; the operating system says what moved from here on');
    teller = undefined;
    if (wakeWatchman) return heard.moved(undefined);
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
  let tree = teller === undefined || wakeWatchman ? watchTree(root, index, tell) : watchQuestions(index, tell);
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
  /** Whether the checkout is one folder of a repository. */
  readonly partial: boolean;
  /** Whether git is rewriting the checkout now. */
  busy(): boolean;
  /** Tells that something moved, when it did since the last comparison. What git could not read counts as moved. */
  compared(moved: Moved): Promise<void>;
}

export async function hearGit(root: string): Promise<GitHeard> {
  let state = await gitState(root);
  const repository = state !== undefined;
  return {
    partial: state?.partial === true,
    busy: () => state?.busy() === true,
    compared: async (moved) => {
      if (!repository || state?.moved() === false) return;
      moved(undefined);
      state = await gitState(root);
    },
  };
}

/** What moved and no watcher told: a write through a memory map is told once the map is closed. */
export interface Unheard {
  /**
   * What git says about `told`, or about everything without it. A file is stamped before git reads it, so an edit
   * after that is found by the next question.
   */
  before<T extends { readonly changed: readonly string[] }>(told: readonly string[] | undefined, read: () => Promise<T | undefined>): Promise<T | undefined>;
  /** Of the tracked files and `known`, those that moved since they were seen. Undefined when git cannot say. */
  found(known: readonly string[]): Promise<readonly string[] | undefined>;
}

export function unheard(root: string): Unheard {
  let seen = new Map<string, string>();
  const stamps = (paths: Iterable<string>): Promise<[string, string][]> => Promise.all([...paths].map(async (path) => {
    const stat = await lstat(join(root, path), { bigint: true }).catch(() => undefined);
    return [path, stat === undefined ? 'gone' : [stat.ino, stat.mode, stat.size, stat.mtimeNs, stat.ctimeNs].join(' ')];
  }));
  const saw = async (paths: readonly string[]): Promise<void> => {
    for (const [path, stamp] of await stamps(paths)) seen.set(path, stamp);
  };
  const found = async (known: readonly string[]): Promise<readonly string[] | undefined> => {
    const tracked = await statChanges(root);
    if (tracked === undefined) return undefined;
    const now = await stamps(new Set([...tracked, ...known]));
    const moved = now.filter(([path, stamp]) => seen.get(path) !== stamp).map(([path]) => path);
    seen = new Map(now);
    return moved;
  };
  return {
    found,
    before: async (told, read) => {
      if (told === undefined) await found([]);
      else await saw(told);
      const changes = await read();
      // Git told of these just now, and each stays in the list that the next question has git read.
      if (told === undefined && changes !== undefined) await saw(changes.changed);
      return changes;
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
  let waking = false;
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
    wake: () => {
      if (waking) return;
      waking = true;
      void poll(watchmanSettled).finally(() => { waking = false; });
    },
    close: () => { closed = true; },
  };
}
