/**
 * `variance daemon`'s files beside the index, and what Node asks of the addon
 * about it. The wait itself is one, in `native/src/cli_daemon.rs`, and the
 * native command line runs the same.
 */

// compass: variance-authority.reach.source-index

import { native, nativeRefusal } from './addon.js';
import { writtenByRun } from './test-selection/seam-files.js';

/** Where the daemon of the index at `index` keeps its files; native names them, because it asks with them too. */
export function daemonPlaces(index: string): DaemonPlaces {
  const addon = native();
  if (addon === undefined) throw new Error(`\`variance daemon\` needs the native addon, which did not load: ${nativeRefusal()}`);
  return addon.daemonPlaces(index);
}

export interface DaemonPlaces {
  /** The file the daemon holds locked while it keeps the checkout, which only another daemon asks for. */
  readonly hold: string;
  /** The file it holds locked for questions to find. */
  readonly runs: string;
  /** The folder questions for the index leave their files in. */
  readonly questions: string;
  /** The folder questions for the index without its follow-ups leave theirs in. */
  readonly sources: string;
  /** The folder runners leave theirs in, for the changed files. */
  readonly selections: string;
}

/** A question left for the daemon: what it waits for, and the name of its file in the folder of that kind. */
export interface Question {
  /** The index and its follow-ups, the index alone, or the changed files for a selection, which wait for no index. */
  readonly kind: 'index' | 'source' | 'selection';
  readonly name: string;
}

/** The folder a list of ignore rules or attributes at `path` is about, empty at the top; undefined for any other file. */
export function ruledFolder(path: string): string | undefined {
  return native()!.ruledFolder(path) ?? undefined;
}

/** Tell questions that this process keeps the index at `index`, until it lets go or ends. Only for the one that holds `DaemonPlaces.hold`. */
export function daemonRuns(index: string): { release(): void } {
  const addon = native();
  if (addon === undefined) throw new Error(`\`variance daemon\` needs the native addon, which did not load: ${nativeRefusal()}`);
  return addon.daemonRuns(index);
}

/**
 * Wait for the daemon to index every edit made before this call. True when it
 * says it has; false when it could not, after giving `say` the line for standard
 * error and the reason alone; undefined at once where no daemon runs. For
 * `source` it leaves out the index's follow-ups.
 */
export async function daemonCaughtUp(index: string, say: (line: string, why: string) => void, what: 'index' | 'source' = 'index'): Promise<boolean | undefined> {
  const ended = await native()?.daemonCaughtUp(index, what === 'source');
  if (ended === undefined) return undefined;
  if (ended.said !== undefined && ended.why !== undefined) say(ended.said, ended.why);
  return ended.caughtUp;
}

/**
 * The line that dates a source answer. A generation read without comparing it
 * with the checkout may miss what changed since, so its line says that;
 * `unseen` as a sentence is why a comparison that was asked for was not made.
 */
export function snapshotLine(at: string, unseen: boolean | string): string {
  const addon = native();
  if (addon === undefined) throw new Error(`an answer is dated by the native addon, which did not load: ${nativeRefusal()}`);
  return addon.snapshotLine(at, unseen === false, typeof unseen === 'string' ? unseen : undefined);
}

/** How the files git reads before it says what a checkout holds looked at one moment. */
export interface GitState {
  /** Whether the checkout is one folder of a repository, so git reads files above it too. */
  readonly partial: boolean;
  /** Whether any of them was written, made or removed since. */
  moved(): boolean;
  /** Whether git is rewriting the checkout now. */
  busy(): boolean;
}

/** How what git reads in the checkout at `root` looks now; undefined outside a repository. */
export async function gitState(root: string): Promise<GitState | undefined> {
  return await native()?.gitState(root) ?? undefined;
}

/**
 * Whether the index at `index` is read from any of `paths`, relative to `root`:
 * the checkout's own files, which packages are installed, and what decides
 * which files git lists. Nothing else git ignores is read. Undefined paths, and
 * what nobody can say, count as read. What a test run writes for itself is not
 * read, so the run does not wait for it.
 */
export async function indexReads(root: string, index: string, paths: readonly string[] | undefined): Promise<boolean> {
  return await native()?.indexReads(root, index, paths?.filter((path) => !writtenByRun(root, path))) ?? true;
}

/** How every file git tracks in a checkout looked when it was last seen. */
export interface FilesSeen {
  /** `paths`, relative to the checkout, are seen as they look now; without them, every file git tracks. Returns those of `paths` that were seen before and moved since. */
  saw(paths?: string[]): Promise<string[]>;
  /** Of the tracked files and `known`, those that moved since they were seen; `null` until all were seen once. */
  moved(known: string[]): Promise<string[] | null>;
}

/**
 * How every file git tracks in the checkout at `root` looked when it was last seen, a link as itself: equal while the
 * file is not written, replaced or moved. A submodule looks like the commit it has checked out.
 */
export function filesSeen(root: string): FilesSeen {
  const addon = native();
  if (addon === undefined) throw new Error(`\`variance daemon\` needs the native addon, which did not load: ${nativeRefusal()}`);
  return new addon.FilesSeen(root);
}

/** What Watchman says moved below a checkout. */
export interface WatchmanMoved {
  /** Ask from here the next time. */
  readonly clock: string;
  /** The files, relative to the checkout; absent when Watchman cannot say which, or names over a thousand. */
  readonly files?: readonly string[];
}

/**
 * What moved below `root` since the clock `since`; without one, the clock to ask
 * from. Undefined where no Watchman watches all of the checkout: none is started.
 */
export async function watchmanMoved(root: string, index: string, since: string | undefined): Promise<WatchmanMoved | undefined> {
  return await native()?.watchmanMoved(root, index, since) ?? undefined;
}

/** `watchmanMoved`, once Watchman has seen every change made before the call. */
export async function watchmanSettled(root: string, index: string, since: string): Promise<WatchmanMoved | undefined> {
  return await native()?.watchmanSettled(root, index, since) ?? undefined;
}

/** What the system told of a checkout since the last time. */
export interface TreeTold {
  /** The files that moved, relative to the checkout; absent when nobody can say which. */
  readonly files?: readonly string[];
  /** The questions left after they moved. */
  readonly asked: readonly Question[];
  /** Why the checkout is not watched, the first time. */
  readonly said?: string;
}

/** A watch, from `watchTree` or `watchQuestions` until it is closed. */
export interface TreeWatch {
  /** Watch anew, and tell that everything moved. */
  again(): void;
  close(): void;
}

/**
 * Tell what moves in the checkout at `root` and which questions are left for the
 * index at `index`, in the order it happened. Resolves once every later change
 * is told.
 */
export async function watchTree(root: string, index: string, tell: (told: TreeTold) => void): Promise<TreeWatch> {
  return watching().watchTree(root, index, tell);
}

/** Tell which questions are left for the index at `index`. Resolves once every later one is told. */
export async function watchQuestions(index: string, tell: (told: TreeTold) => void): Promise<TreeWatch> {
  return watching().watchQuestions(index, tell);
}

function watching(): NonNullable<ReturnType<typeof native>> {
  const addon = native();
  if (addon === undefined) throw new Error(`the checkout is watched by the native addon, which did not load: ${nativeRefusal()}`);
  return addon;
}
