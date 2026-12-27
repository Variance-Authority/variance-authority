/**
 * `variance daemon`'s files beside the index, and what Node asks of the addon
 * about it. The wait itself is one, in `native/src/cli_daemon.rs`, and the
 * native command line runs the same.
 */

// compass: variance-authority.reach.source-index

import { native, nativeRefusal } from './addon.js';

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
  /** The folder questions leave their files in. */
  readonly questions: string;
}

/** Tell questions that this process keeps the index at `index`, until it lets go or ends. Only for the one that holds `DaemonPlaces.hold`. */
export function daemonRuns(index: string): { release(): void } {
  const addon = native();
  if (addon === undefined) throw new Error(`\`variance daemon\` needs the native addon, which did not load: ${nativeRefusal()}`);
  return addon.daemonRuns(index);
}

/**
 * Wait for the daemon to index every edit made before this call. True when it
 * says it has; false at once without a daemon, and after saying why to `say`
 * when the answer comes from the last index it finished.
 */
export async function daemonCaughtUp(index: string, say: (text: string) => void): Promise<boolean> {
  const ended = await native()?.daemonCaughtUp(index);
  if (ended === undefined) return false;
  if (ended.said !== '') say(ended.said);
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
  /** The checkout's own git directory. */
  readonly directory: string;
  /** Whether any of them was written, made or removed since. */
  moved(): boolean;
}

/** How what git reads in the checkout at `root` looks now; undefined outside a repository. */
export async function gitState(root: string): Promise<GitState | undefined> {
  return await native()?.gitState(root) ?? undefined;
}

/** Whether git ignores every one of `paths`, relative to `root`. A git that cannot say counts as no. */
export async function ignoresAll(root: string, paths: readonly string[]): Promise<boolean> {
  return await native()?.ignoresAll(root, [...paths]) ?? false;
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
 * from. `synced` waits until Watchman has seen every change made before the call.
 * Undefined where no Watchman watches all of the checkout: none is started.
 */
export async function watchmanMoved(root: string, index: string, since: string | undefined, synced: boolean): Promise<WatchmanMoved | undefined> {
  return await native()?.watchmanMoved(root, index, since, synced) ?? undefined;
}
