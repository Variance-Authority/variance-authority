/**
 * `variance daemon`: keep one checkout's index current, and let questions wait for it.
 *
 * Three states. A change makes it dirty; a dirty checkout is updated, one update
 * at a time; a change that arrives meanwhile makes it dirty again.
 *
 *     idle --change--> dirty --pause and rest over, or somebody asks--> running --> idle or dirty
 *
 * The path in an event is read only to decide whether an update is due, never
 * what the update reads: it asks git, or Watchman, for that. So a thousand
 * events and one cost the same, and an event that names no file is as good as
 * one that does.
 *
 * A question asks with a file. It writes one beside the index and waits until
 * the daemon removes it. The file is seen by the watcher that sees the edits, so
 * every edit made before the question was seen before it. A socket would not do:
 * an agent's sandbox refuses it, and lets the checkout be written.
 *
 * Everything here takes values and returns values. `daemon-run.ts` asks git, the
 * clock and the update, and does what is returned.
 */

// compass: variance-authority.reach.source-index

/** How long the checkout is quiet before an update nobody asked for. */
const PAUSE = 300;
/** An update nobody asked for is followed by this many times its own length of rest: a tenth of the time at most. */
const REST = 9;

/** Git's own folder, compared by its files instead, and what tools write while they run. */
const NOT_READ = /(?:^|\/)(?:\.git|node_modules\/\.cache)(?:\/|$)/u;
/** The folder itself too: an install may rename it into place. Git ignores these, and the index holds their declarations and the configuration a `tsconfig.json` extends. */
const INSTALLED = /(?:^|\/)node_modules(?:\/|$)/u;
/** What git reads its rules from. One of these may ignore itself, and git follows it all the same. */
const RULES = /(?:^|\/)\.git(?:ignore|attributes)$/u;

/** What moved since the last look. */
export interface Moves {
  /** These paths moved, or something nobody can name. */
  heard(paths: readonly string[] | undefined): void;
  /** Somebody asked. */
  asked(): void;
  /**
   * Whether the index is due an update for what was heard since the last call, or the paths that decide it:
   * it is due one when the index reads any of them. `git` is whether what git reads has moved since then.
   */
  due(git: boolean): boolean | readonly string[];
}

/**
 * `own` is the index's folder. An index is `partial` when it is of one folder of a repository: it holds
 * what that folder imports from beside it, where no watch of the folder reaches, so every question is due an update.
 */
export function moves(own: string, partial: boolean): Moves {
  let paths = new Set<string>();
  // Nothing is known of the checkout yet.
  let unnamed = true;
  return {
    heard: (moved) => {
      if (moved === undefined) unnamed = true;
      else for (const path of moved) paths.add(path);
    },
    asked: () => { unnamed ||= partial; },
    due: (git) => {
      const [named, all] = [paths, unnamed];
      paths = new Set();
      unnamed = false;
      if (git || all) return true;
      const read = [...named].filter((path) => !path.startsWith(own) && !NOT_READ.test(path));
      if (read.some((path) => INSTALLED.test(path) || RULES.test(path))) return true;
      return read.length > 0 && read;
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
