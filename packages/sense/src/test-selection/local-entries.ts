// compass: variance-authority.reach

import { existsSync } from 'node:fs';
import { native } from '../addon.js';

/** What the local record says of the tests asked about: the passes that still hold, and every failed or unfinished run. */
export interface LocalEntries {
  readonly held: readonly string[];
  readonly failed: readonly string[];
}

/**
 * The entries of the record at `local`: of the tests in `asked`, those whose last run passed over
 * everything as the checkout at `root` holds it now, and every failure. `since` is the commits the asked
 * tests were charged from. A record that is absent or cannot be read says nothing, which costs runs and
 * skips none.
 */
export function localEntries(local: string, root: string, asked: readonly string[], since: readonly string[], noGit = false): LocalEntries {
  const none = { held: [], failed: [] };
  return existsSync(local) ? (native()?.localEntries?.(root, local, [...asked], [...since], noGit) ?? none) : none;
}

/** Whether a pass over uncommitted edits answers for a test named for the reasons of `kinds`. With no addon it answers for none. */
export function passAnswers(kinds: readonly string[]): boolean {
  return native()?.passAnswers?.([...kinds]) ?? false;
}
