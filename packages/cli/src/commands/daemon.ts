/**
 * `variance daemon`: keep one checkout's index current, and let questions wait for it.
 *
 * Three states. A change makes it dirty; a dirty checkout is updated, one update
 * at a time; a change that arrives meanwhile makes it dirty again.
 *
 *     idle --change--> dirty --pause and rest over, or somebody asks--> running --> idle or dirty
 *
 * The watcher names candidates. Git decides which ones still differ. A runner
 * receives those names through its question file once the source index is ready.
 * Other questions wait for the follow-ups too, then their file disappears.
 *
 * Nothing here reads a file, a clock or git. `daemon-run.ts` hands in what they
 * say, and does what is returned.
 */

// compass: variance-authority.reach.source-index

import { posix } from 'node:path';

/** How long the checkout is quiet before an update nobody asked for. */
const PAUSE = 300;
/** An update nobody asked for is followed by this many times its own length of rest: a tenth of the time at most. */
const REST = 9;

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
  readonly answer?: { readonly questions: readonly string[]; readonly updated: boolean };
  /** Start an update, and say `ended` when it has; or wait this many ms, and say `rested`. Either one ends the wait before it. */
  readonly next?: 'update' | number;
}

/** `at` is the time, in ms. */
export interface Machine {
  changed(at: number): Step;
  asked(question: string, at: number): Step;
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
  let going: string[] = [];
  let waiting: string[] = [];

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
  first(question: string): boolean;
  /** Of the questions there `now`, those that were there at the last call too and were never heard: events were lost, and edits with them. */
  missed(now: readonly string[]): readonly string[];
}

export function questions(): Questions {
  let known = new Set<string>();
  let before = new Set<string>();
  return {
    first: (question) => known.size < known.add(question).size,
    missed: (now) => {
      const lost = now.filter((question) => before.has(question) && !known.has(question));
      before = new Set(now);
      known = new Set(now.filter((question) => known.has(question)));
      return lost;
    },
  };
}

/** The files that decide what git lists and how it reads it. */
const RULES = /(^|\/)\.git(ignore|attributes)$/;

/** What a question waits for: the index and its follow-ups, or the changed files for a selection or for a recording. */
export type Kind = 'index' | 'selection' | 'recording';

/** The name carries the kind, because a file is heard as soon as it is made and may be read before anything is written in it. */
export function kindOf(question: string): Kind {
  if (question.startsWith('changes-')) return 'selection';
  return question.startsWith('paths-') ? 'recording' : 'index';
}

/** A runner's question: its answer once git gave one, and what was heard since git was asked; `heard` is undefined when that takes the answer back. */
interface Held {
  list?: string;
  heard: Set<string> | undefined;
}

/** Decisions about the paths to check and the work each question must wait for. */
export function tracking(partial: boolean) {
  const limit = 1_000;
  let candidates: Set<string> | undefined;
  let reconciled = 0;
  let sourceOnly = false;
  let runnerAskedLast = false;
  // Whether the listing the index holds may miss a write no watcher told; one may predate this daemon.
  let listAgain = true;
  let updating = false;
  // Whether an update may have read a file after the watcher told of it and before the last look.
  let raced = false;
  // A question owns the status taken at its barrier, even while the index is catching up.
  const held = new Map<string, Held>();
  const ordinary = new Set<string>();
  const gitInternal = (path: string): boolean => path === '.git' || path.startsWith('.git/');

  return {
    /** The files known to differ from the commit, or that moved since that was checked. */
    known: (): readonly string[] => [...candidates ?? []],
    moved(paths: readonly string[] | undefined) {
      // The private tree will read live bytes. A pending list cannot certify what moved after its Git check,
      // unless git ignores it: an update writes into a cache that is often inside the checkout.
      const named = paths?.filter((path) => !gitInternal(path));
      // bound: the runners that ask at once
      for (const reply of held.values()) {
        for (const path of named ?? []) reply.heard?.add(path);
        // A rule may ignore its own file, and still decide what git lists.
        if (named === undefined || named.some((path) => RULES.test(path)) || (reply.heard?.size ?? 0) > limit) reply.heard = undefined;
      }
    },
    look(question: string | undefined, paths: readonly string[] | undefined, at: number) {
      const kind = question === undefined ? undefined : kindOf(question);
      const runner = kind === 'selection' || kind === 'recording';
      if (question !== undefined) runnerAskedLast = runner;
      if (question !== undefined && kind === 'index') ordinary.add(question);
      const followUps = kind === 'index' && sourceOnly;
      const due = !partial && at - reconciled > 600_000;
      if (paths === undefined || due) candidates = undefined;
      else for (const path of paths) {
        if (gitInternal(path)) continue;
        // Ignore and attribute changes affect siblings below the rule, including untracked files.
        const scope = RULES.test(path) ? posix.dirname(path) : path;
        if (scope === '.') candidates = undefined;
        else candidates?.add(scope);
      }
      // Undefined leaves Git alone, null asks about the whole checkout, [] is known clean.
      const check = !partial && (runner || due || paths === undefined);
      const names = !check ? undefined : candidates && candidates.size <= limit ? [...candidates] : null;
      const reply = runner ? question : undefined;
      if (reply !== undefined) held.set(reply, { heard: new Set() });
      return { names, followUps, paths: due ? undefined : paths, reply };
    },
    checked(changes: { changed: readonly string[]; gone: readonly string[] } | undefined, names: readonly string[] | null | undefined, at: number, reply?: string): Step | undefined {
      const asked = reply === undefined ? undefined : held.get(reply);
      if (changes && asked && changes.changed.length + changes.gone.length <= limit) asked.list = JSON.stringify(changes);
      if (names !== undefined) candidates = changes && new Set([...changes.changed, ...changes.gone]);
      if (names === null) reconciled = at;
      // Recording needs Git's answer even when a source update is still running.
      if (reply !== undefined && kindOf(reply) === 'recording') return { answer: { questions: [reply], updated: true } };
      return undefined;
    },
    /** How to update: a runner reads the source index alone, and whoever asks about the code also reads what follows it. */
    update() {
      sourceOnly = runnerAskedLast && ordinary.size === 0;
      return sourceOnly ? '--fast-index' : '--wait';
    },
    /** What the watcher `told` since the last look, and what was `found` moved whoever told it. Undefined where either cannot say. */
    unheard(told: readonly string[] | undefined, found: readonly string[] | undefined) {
      listAgain ||= told === undefined || found === undefined || found.some((path) => raced || !told.includes(path));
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
    /** What was heard since git was asked for `question`, where its answer still stands if git ignores all of it. */
    heard(question: string): readonly string[] {
      const reply = held.get(question);
      return reply?.list === undefined ? [] : [...reply.heard ?? []];
    },
    /** Git ignores these `paths`, so they take no answer back. */
    ignored(question: string, paths: readonly string[]) {
      for (const path of paths) held.get(question)?.heard?.delete(path);
    },
    /** The answer to give, once: undefined where git gave none, or where something it may list was heard since. */
    answered(question: string) {
      ordinary.delete(question);
      const reply = held.get(question);
      held.delete(question);
      return reply?.heard?.size === 0 ? reply.list : undefined;
    },
  };
}
