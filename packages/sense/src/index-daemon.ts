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
  /** The daemon's own file, touched every second while it runs. */
  readonly heartbeat: string;
  /** The folder questions leave their files in. */
  readonly questions: string;
}

/** Whether a daemon keeps this index now. */
export function daemonAlive(index: string): boolean {
  return native()?.daemonAlive(index) ?? false;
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

/** What git reads before it says what the checkout at `root` holds. */
export interface GitInputs {
  /** The checkout's own git directory. */
  readonly directory: string;
  /** Its files, there or not. */
  readonly files: readonly string[];
}

/** What git reads before it says what the checkout at `root` holds; undefined outside a repository. */
export async function gitInputs(root: string): Promise<GitInputs | undefined> {
  return await native()?.gitInputs(root) ?? undefined;
}

/** One text over `files` that differs once any of them is written, made or removed. */
export function filesState(files: readonly string[]): string {
  return native()?.filesState([...files]) ?? '';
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
