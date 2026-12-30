/**
 * `variance daemon`: keep one checkout's index current, and let questions wait for it.
 *
 * Three states. A change makes it dirty; a dirty checkout is updated, one update
 * at a time; a change that arrives meanwhile makes it dirty again.
 *
 *     idle --change--> dirty --pause and rest over, or somebody asks--> running --> idle or dirty
 *
 * The watcher names candidates. Git decides which ones still differ. A runner
 * that asks what changed is told as soon as git has, and waits for no update.
 * A question for the index waits for these states, then its file disappears.
 *
 * Nothing here reads a file, a clock or git. `daemon-run.ts` hands in what they
 * say, and does what is returned.
 */

// compass: variance-authority.reach.source-index

import type { Question } from '@variance-authority/sense/source-index';

/** How long the checkout is quiet before an update nobody asked for. */
const PAUSE = 300;
/** An update nobody asked for is followed by this many times its own length of rest: a tenth of the time at most. */
const REST = 9;

/** A path that moved, and the folder whose files git lists by the rules in it: undefined for a file without rules, '' for the whole checkout. */
export interface Moved {
  readonly path: string;
  readonly rules: string | undefined;
}

/** What moved since the last look. */
export interface Moves {
  /** These paths moved, or something nobody can name. */
  heard(paths: readonly string[] | undefined): void;
  /** The paths heard since the last call; undefined when some of them have no name. */
  since(): readonly string[] | undefined;
}

export function moves(): Moves {
  let paths = new Set<string>();
  // Nothing is known of the checkout yet.
  let unnamed = true;
  return {
    heard: (moved) => {
      if (moved === undefined) unnamed = true;
      else for (const path of moved) paths.add(path);
    },
    since: () => {
      const told = unnamed ? undefined : [...paths];
      paths = new Set();
      unnamed = false;
      return told;
    },
  };
}

/** What to do now. */
export interface Step {
  /** These questions are let go, told whether the index was brought up to date. */
  readonly answer?: { readonly questions: readonly Question[]; readonly updated: boolean };
  /** Start an update, and say `ended` when it has; or wait this many ms, and say `rested`. Either one ends the wait before it. */
  readonly next?: 'update' | number;
}

/** `at` is the time, in ms. */
export interface Machine {
  changed(at: number): Step;
  asked(question: Question, at: number): Step;
  /** The wait is over. Git is `busy` in the middle of a checkout, a rebase step or a commit. */
  rested(busy: boolean, at: number): Step;
  ended(updated: boolean, at: number): Step;
}

/** The three states. */
export function machine(): Machine {
  let dirty = false;
  let running = false;
  let started = 0;
  let restUntil = 0;
  // Questions the running update answers, and those that wait for the next one.
  let going: Question[] = [];
  let waiting: Question[] = [];

  const run = (at: number): Step => {
    going = waiting;
    waiting = [];
    dirty = false;
    running = true;
    started = at;
    return { next: 'update' };
  };

  const next = (at: number): Step => {
    if (running) return {};
    return waiting.length > 0 ? run(at) : { next: Math.max(PAUSE, restUntil - at) };
  };

  return {
    changed: (at) => { dirty = true; return next(at); },
    asked: (question, at) => {
      if (dirty) {
        waiting.push(question);
        return next(at);
      }
      if (!running) return { answer: { questions: [question], updated: true } };
      going.push(question);
      return {};
    },
    rested: (busy, at) => (busy ? next(at) : run(at)),
    ended: (updated, at) => {
      running = false;
      restUntil = at + REST * (at - started);
      const answer = { questions: going, updated };
      // A failed update is tried again when something moves or somebody asks, not over and over.
      if (dirty) return { answer, ...next(at) };
      dirty = !updated;
      return { answer };
    },
  };
}

/** Which questions were heard, and which were not though they are there. */
export interface Questions {
  /** Whether this is the first time `question` is heard. */
  first(question: Question): boolean;
  /** Of the questions there `now`, those that were there at the last call too and were never heard: events were lost, and edits with them. */
  missed(now: readonly Question[]): readonly Question[];
}

export function questions(): Questions {
  let known = new Set<string>();
  let before = new Set<string>();
  // One process may ask twice at one time, once for each kind.
  const key = ({ kind, name }: Question): string => `${kind}/${name}`;
  return {
    first: (question) => known.size < known.add(key(question)).size,
    missed: (now) => {
      const lost = now.filter((question) => before.has(key(question)) && !known.has(key(question)));
      before = new Set(now.map(key));
      known = new Set([...before].filter((question) => known.has(question)));
      return lost;
    },
  };
}

/** Decisions about the paths to check and the work each question must wait for. */
export function tracking() {
  // Git is given at most this many names; past it, it reads the whole checkout.
  // Git takes longer for each name the more files it tracks. Naming 200 costs what a whole look does, 0.2 s, on 100,000 files, and a third of it on Kibana.
  const limit = 200;
  let candidates: Set<string> | undefined;
  let reconciled = 0;
  let sourceOnly = false;
  let runnerAskedLast = false;
  // Whether the listing the index holds may miss a write no watcher told; one may predate this daemon.
  let listAgain = true;
  let updating = false;
  // Whether an update may have read a file after the watcher told of it and before the last look.
  let raced = false;
  const ordinary = new Set<Question>();
  // This checkout's own, at its top. A `.git` further down is another repository's, whose commits git answers for.
  const gitInternal = (path: string): boolean => path === '.git' || path.startsWith('.git/');

  return {
    /** The files known to differ from the commit, or that moved since that was checked. */
    known: (): readonly string[] => [...candidates ?? []],
    /** Somebody asked `question`. Whether it waits for follow-ups that the last update left out. */
    asked(question: Question): boolean {
      runnerAskedLast = question.kind !== 'index';
      if (question.kind === 'index') ordinary.add(question);
      return question.kind === 'index' && sourceOnly;
    },
    /** What git is to be asked, for `question` or for none, once `paths` moved. */
    look(question: Question | undefined, paths: readonly Moved[] | undefined, at: number) {
      // Git's look at tracked files finds an unheard edit, and never an unheard new file: only a full listing does.
      const due = at - reconciled > 600_000;
      if (paths === undefined || due) candidates = undefined;
      else for (const { path, rules } of paths) {
        if (gitInternal(path)) continue;
        // Ignore and attribute changes affect siblings below the rule, including untracked files.
        const scope = rules ?? path;
        if (scope === '') candidates = undefined;
        else candidates?.add(scope);
      }
      // Undefined leaves Git alone, null asks about the whole checkout, [] is known clean.
      const check = question?.kind === 'selection' || due || paths === undefined;
      const names = !check ? undefined : candidates && candidates.size <= limit ? [...candidates] : null;
      // A run is answered from what git tracks as it is on the disk, whatever a watcher told.
      const sweep = question !== undefined && question.kind !== 'index';
      return { names, sweep, paths: due ? undefined : paths?.map(({ path }) => path) };
    },
    /** What git said of `names`: the list to give the runner that asked, undefined where git gave none. */
    checked(changes: { changed: readonly string[]; gone: readonly string[] } | undefined, names: readonly string[] | null | undefined, at: number): string | undefined {
      if (names !== undefined) candidates = changes && new Set([...changes.changed, ...changes.gone]);
      if (names === null) reconciled = at;
      return changes && JSON.stringify(changes);
    },
    /** How to update: a runner reads the source index alone, and whoever asks about the code also reads what follows it. */
    update() {
      sourceOnly = runnerAskedLast && ordinary.size === 0;
      return sourceOnly ? '--fast-index' : '--wait';
    },
    /** Of what the watcher told since the last look, what `moved`, and what was `found` moved untold. Undefined where either cannot say. */
    unheard(moved: readonly string[] | undefined, found: readonly string[] | undefined) {
      listAgain ||= moved === undefined || found === undefined || found.length > 0 || (raced && moved.length > 0);
      raced = updating;
    },
    /** An update begins. Whether git must list every file for it, not only what Watchman says moved. */
    begins(): boolean {
      const again = listAgain;
      listAgain = false;
      updating = true;
      raced = true;
      return again;
    },
    /** The update that began with `again` ended. */
    ends(again: boolean, done: boolean) {
      updating = false;
      if (!done) listAgain ||= again;
    },
    /** An index question was let go. */
    answered(question: Question) {
      ordinary.delete(question);
    },
  };
}
