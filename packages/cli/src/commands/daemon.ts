/**
 * `variance daemon`: keep one checkout's index current, and let questions wait for it.
 *
 * Three states. A change makes it dirty; a dirty checkout is updated, one update
 * at a time; a change that arrives meanwhile makes it dirty again.
 *
 *     idle --change--> dirty --pause and rest over, or somebody asks--> running --> idle or dirty
 *
 * An event says when to update, never what moved: the update asks git, or
 * Watchman, for that. So a thousand events and one cost the same, and an event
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

/** Whether one of the `moved` paths makes the checkout dirty by its name alone, and those only git can say it of. `own` is the index's folder. */
export function sorted(moved: Iterable<string>, own: string): { readonly counts: boolean; readonly askGit: readonly string[] } {
  const askGit = [...moved].filter((path) => !path.startsWith(own) && !NOT_READ.test(path));
  return { counts: askGit.some((path) => INSTALLED.test(path) || RULES.test(path)), askGit };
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
  let waiting: string[] = [];

  const run = async (): Promise<void> => {
    cancel();
    const questions = waiting;
    waiting = [];
    dirty = false;
    running = true;
    const started = now();
    const updated = await update();
    running = false;
    restUntil = now() + REST * (now() - started);
    for (const question of questions) answered(question, updated);
    // A failed update is tried again when something moves or somebody asks, not over and over.
    const idle = !dirty && waiting.length === 0;
    dirty ||= !updated;
    if (updated || !idle) next();
  };

  const next = (): void => {
    if (running || stopped) return;
    if (!dirty) {
      // Nothing moved since the last update began, so a question that arrived during it is answered by it.
      for (const question of waiting.splice(0)) answered(question, true);
      return;
    }
    if (waiting.length > 0) return void run();
    cancel();
    cancel = after(Math.max(PAUSE, restUntil - now()), () => (gitBusy() ? next() : void run()));
  };

  return {
    changed: () => { dirty = true; next(); },
    asked: (question) => { waiting.push(question); next(); },
    stop: () => { stopped = true; cancel(); },
  };
}
