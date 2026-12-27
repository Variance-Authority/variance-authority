/**
 * `variance daemon`'s files beside the index, and what Node asks of the addon
 * about it. The wait itself is one, in `native/src/cli_daemon.rs`, and the
 * native command line runs the same.
 */

// compass: variance-authority.reach.source-index

import { native } from './addon.js';

/** The daemon's file beside the index: touched every second while it runs. */
export const daemonPath = (index: string): string => `${index}.daemon`;
/** Where questions leave their files. */
export const askedPath = (index: string): string => `${index}.asked`;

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

/** Every file git reads before it says what the checkout at `root` holds, there or not; none when git could not say. */
export async function gitInputs(root: string): Promise<readonly string[]> {
  return await native()?.gitInputs(root) ?? [];
}

/** Whether git ignores every one of `paths`, relative to `root`. A git that cannot say counts as no. */
export async function ignoresAll(root: string, paths: readonly string[]): Promise<boolean> {
  return await native()?.ignoresAll(root, [...paths]) ?? false;
}

/** The Watchman watch over `root`; undefined where none covers it. No server is started and no watch is added. */
export async function watchmanWatch(root: string, index: string): Promise<WatchmanWatch | undefined> {
  return await native()?.watchmanWatch(root, index) ?? undefined;
}

/** The Watchman watch that covers a checkout. */
export interface WatchmanWatch {
  readonly socket: string;
  readonly watched: string;
  /** The checkout below the watched folder, absent when they are the same. */
  readonly relative?: string;
  /** What moved after this moment is still to be told. */
  readonly clock: string;
}
