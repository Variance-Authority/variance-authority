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

/** What decides whether a connection of `variance serve` keeps a daemon. */
export interface Connection<Launch> {
  /** The checkout's own `daemon`, `undefined` where nothing says. */
  readonly setting: boolean | undefined;
  readonly justAnswer: boolean;
  readonly ci: boolean;
  /** What starts the daemon's updates. A library that calls the program has none to give. */
  readonly launch: Launch | undefined;
  readonly inGit: boolean;
}

/**
 * What the connection keeps a daemon with, or nothing where it keeps none. `why` is there only when the reader would
 * expect one: CI, where no edit follows, and a refusal somebody typed need no word.
 */
export function daemonFor<Launch>(asked: Connection<Launch>): { readonly launch?: Launch; readonly why?: string } {
  if (asked.setting === false || asked.justAnswer || asked.ci || asked.launch === undefined) return {};
  // A client set up for every project may start the server in a home folder, and nobody asked to have that indexed.
  if (!asked.inGit) return { why: 'is not in a git checkout, so no daemon keeps it' };
  return { launch: asked.launch };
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

/** One look at the checkout: what git is asked, and what is looked at beside it. */
export interface Look {
  /** Undefined leaves git alone, null asks about the whole checkout, [] is known clean. */
  readonly names: readonly string[] | null | undefined;
  /** The files told to have moved; undefined is every file. */
  readonly paths: readonly string[] | undefined;
  /** Where every tracked file is looked at for what nobody told: the other files to look at with them. */
  readonly known: readonly string[] | undefined;
  readonly question: Question | undefined;
  /** Whether the question waits for follow-ups that the last update left out. */
  readonly followUps: boolean;
  /** The look that this one repeats, for what was found moved beside it. */
  readonly after?: Look;
}

/** What a look saw. `changes` is undefined where git gave none, `moved` is of the files told, and `found` of the others. */
export interface Saw {
  readonly changes: { readonly changed: readonly string[]; readonly gone: readonly string[] } | undefined;
  readonly moved: readonly string[];
  /** Undefined where nobody can say. Counts only where the look has `known`: elsewhere nothing was looked at beside what was told. */
  readonly found: readonly Moved[] | undefined;
}

/** What to do after a look. */
export interface Looked {
  /** Look again first: nothing else is to be done yet. */
  readonly again?: Look;
  /** The runners to give a list, told before the index is looked at: what an update does moves nothing that git read. */
  readonly lists: readonly { readonly question: Question; readonly list: string }[];
  /** The runners that get no list, and ask git themselves. */
  readonly without: readonly Question[];
  /** The questions that wait for the index. */
  readonly waits: readonly Question[];
  /** The files that moved; undefined is any. */
  readonly paths: readonly string[] | undefined;
  readonly followUps: boolean;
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
  const pathsOf = (moved: readonly Moved[] | undefined): readonly string[] | undefined => moved?.map(({ path }) => path);

  /** What git and the disk are to be asked, for `question` or for none, once `moved` did. */
  const reads = (question: Question | undefined, moved: readonly Moved[] | undefined, at: number) => {
    // Git's look at tracked files finds an unheard edit, and never an unheard new file: only a full listing does.
    const due = at - reconciled > 600_000;
    if (moved === undefined || due) candidates = undefined;
    else for (const { path, rules } of moved) {
      if (gitInternal(path)) continue;
      // Ignore and attribute changes affect siblings below the rule, including untracked files.
      const scope = rules ?? path;
      if (scope === '') candidates = undefined;
      else candidates?.add(scope);
    }
    const check = question?.kind === 'selection' || due || moved === undefined;
    const names = !check ? undefined : candidates && candidates.size <= limit ? [...candidates] : null;
    return { names, paths: due ? undefined : pathsOf(moved) };
  };
  /** Of what the watcher told since the last look, what `moved`, and what was `found` moved untold. Undefined where either cannot say. */
  const unheard = (moved: readonly string[] | undefined, found: readonly Moved[] | undefined): void => {
    listAgain ||= moved === undefined || found === undefined || found.length > 0 || (raced && moved.length > 0);
    raced = updating;
  };

  return {
    /** Look, for `question` or for none, once `moved` did. A checkout is `partial` where it is one folder of a repository. */
    look(question: Question | undefined, moved: readonly Moved[] | undefined, partial: boolean, at: number): Look {
      const followUps = question?.kind === 'index' && sourceOnly;
      if (question !== undefined) runnerAskedLast = question.kind !== 'index';
      if (question?.kind === 'index') ordinary.add(question);
      // What a folder of a repository imports from beside it is not in what git says of the folder, so nobody is given a list.
      if (partial) return { names: undefined, paths: pathsOf(moved), known: undefined, question, followUps };
      const { names, paths } = reads(question, moved, at);
      // A run is answered from what git tracks as it is on the disk, whatever a watcher told. A look at every file finds that by itself.
      const sweep = question !== undefined && question.kind !== 'index' && paths !== undefined;
      return { names, paths, known: sweep ? [...candidates ?? []] : undefined, question, followUps };
    },
    /** What to do once `look` saw this. */
    checked(look: Look, { changes, moved, found }: Saw, at: number): Looked {
      const { names, question, after, followUps } = look;
      if (names !== undefined) candidates = changes && new Set([...changes.changed, ...changes.gone]);
      if (names === null) reconciled = at;
      if (after === undefined) unheard(look.paths && moved, found);
      const paths = after === undefined ? look.paths : after.paths && look.paths && [...after.paths, ...look.paths];
      const done = { lists: [], without: [], waits: [], paths, followUps };
      // Git may have read a file before it was found moved, so it reads that one again.
      if (look.known !== undefined && found?.length !== 0) return { ...done, again: { ...reads(question, found, at), known: undefined, question, followUps, after: look } };
      if (question === undefined) return done;
      if (question.kind !== 'selection') return { ...done, waits: [question] };
      return changes === undefined ? { ...done, without: [question] } : { ...done, lists: [{ question, list: JSON.stringify(changes) }] };
    },
    /** How to update: a runner reads the source index alone, and whoever asks about the code also reads what follows it. */
    update() {
      sourceOnly = runnerAskedLast && ordinary.size === 0;
      return sourceOnly ? '--fast-index' : '--wait';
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
