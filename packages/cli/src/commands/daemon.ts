/**
 * `variance daemon`: keep one checkout's index current, and let questions wait for it.
 *
 * Three states. A change makes it dirty; a dirty checkout is updated, one update
 * at a time; a change that arrives meanwhile makes it dirty again.
 *
 *     idle --change--> dirty --pause and rest over, or somebody asks--> running --> idle or dirty
 *
 * The path in an event is read only to decide whether an update is due, never
 * what the update reads: it asks git, or Watchman, for that. So a thousand events and one cost the same, and an event
 * that names no file is as good as one that does.
 *
 * A question asks with a file. It writes one beside the index and waits until
 * the daemon removes it. The file is seen by the watcher that sees the edits, so
 * every edit made before the question was seen before it. A socket would not do:
 * an agent's sandbox refuses it, and lets the checkout be written.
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

/** Git lists every tracked file each time it is asked, so it is asked about this many paths first, and about the rest together only when it ignores all of these. */
const SLICE = 1_000;

/** What only git and the lexicon can say. */
export interface Asked {
  /** Whether what git reads before it lists a checkout has moved since this was last asked. */
  readonly gitMoved: () => Promise<boolean>;
  readonly ignoresAll: (paths: readonly string[]) => Promise<boolean>;
  /** Whether a file the lexicon read has moved. */
  readonly lexiconMoved: () => Promise<boolean>;
}

/** What moved since the last look. */
export interface Moves {
  /** These paths moved, or something nobody can name. */
  heard(paths: readonly string[] | undefined): void;
  /** Somebody asked. */
  asked(): void;
  /** Whether the index is due an update for what was heard since the last call. */
  due(): Promise<boolean>;
}

/**
 * `own` is the index's folder. An index is `partial` when it is of one folder of a repository: it holds
 * what that folder imports from beside it, where no watch of the folder reaches, so every question is due an update.
 */
export function moves(own: string, partial: boolean, { gitMoved, ignoresAll, lexiconMoved }: Asked): Moves {
  let paths = new Set<string>();
  // Nothing is known of the checkout yet.
  let unnamed = true;
  return {
    heard: (moved) => {
      if (moved === undefined) unnamed = true;
      else for (const path of moved) paths.add(path);
    },
    asked: () => { unnamed ||= partial; },
    due: async () => {
      // Compared at every look, so a question asked right after `git add` or a switch finds it whatever was heard.
      const git = await gitMoved();
      const [named, all] = [paths, unnamed];
      paths = new Set();
      unnamed = false;
      if (git || all) return true;
      const read = [...named].filter((path) => !path.startsWith(own) && !NOT_READ.test(path));
      if (read.length === 0) return false;
      if (read.some((path) => INSTALLED.test(path) || RULES.test(path))) return true;
      for (const some of [read.slice(0, SLICE), read.slice(SLICE)]) if (some.length > 0 && !await ignoresAll(some)) return true;
      // A package may be linked from a folder git ignores, and the index holds what it declares.
      return lexiconMoved();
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

export interface Updates {
  /** Bring the index up to date; false when it could not be. */
  readonly update: () => Promise<boolean>;
  /** Git is in the middle of something: a checkout, a rebase step, a commit. */
  readonly gitBusy: () => boolean;
  /** Whether a question's update succeeded, once it has ended. */
  readonly answered: (question: string, updated: boolean) => void;
  /** The time, in ms. */
  readonly now: () => number;
  /** Call `then` once, `ms` from now, unless what this returns is called first. */
  readonly after: (ms: number, then: () => void) => () => void;
}

export interface Machine {
  changed(): void;
  asked(question: string): void;
  stop(): void;
}

/** The three states, which read no file, git, process or clock. */
export function machine({ update, gitBusy, answered, now, after }: Updates): Machine {
  let dirty = false;
  let running = false;
  let stopped = false;
  let restUntil = 0;
  let cancel = (): void => undefined;
  // Questions the running update answers, and those that wait for the next one.
  let going: string[] = [];
  let waiting: string[] = [];

  const run = async (): Promise<void> => {
    cancel();
    going = waiting;
    waiting = [];
    dirty = false;
    running = true;
    const started = now();
    const updated = await update();
    running = false;
    restUntil = now() + REST * (now() - started);
    for (const question of going) answered(question, updated);
    // A failed update is tried again when something moves or somebody asks, not over and over.
    if (dirty) next();
    else dirty = !updated;
  };

  const next = (): void => {
    if (running || stopped) return;
    if (waiting.length > 0) return void run();
    cancel();
    cancel = after(Math.max(PAUSE, restUntil - now()), () => (gitBusy() ? next() : void run()));
  };

  return {
    changed: () => { dirty = true; next(); },
    asked: (question) => {
      if (stopped) return;
      if (dirty) {
        waiting.push(question);
        next();
      } else if (running) going.push(question);
      else answered(question, true);
    },
    stop: () => { stopped = true; cancel(); },
  };
}
