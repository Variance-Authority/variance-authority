// compass: variance-authority.reach
/**
 * The install, as the commands hand it to the stages after it.
 *
 * [`beyondReach`](https://github.com/Variance-Authority/variance-authority/blob/main/packages/core/src/relate/beyond.ts) reads a bump and a moved
 * manifest back into the repository files they change; this is that reading
 * for an `InstallDiff`, and the patch every reader of a change is then handed:
 * the diff, with each traced file changed whole. No reader of the patch is told
 * a package name. The sentence the selection prints is, because a test the
 * install entered was entered by no changed line, and a reason that says it was
 * names the wrong cause.
 */

import { beyondReach, type BeyondReach, type Relations } from '@variance-authority/core/relate';
import { wholeEntry, withoutFiles } from '@variance-authority/sense/stands';
import type { InstallDiff } from './installed.js';

/**
 * A lockfile or a manifest that moved since the tests ran, as the files it
 * changed whole.
 */
export interface SelectInstall {
  /** The lockfile compared, as the repository names it, when a bump reached a file. */
  readonly lockfile?: string;
  /** The bumped packages that reached a file, the one that reached the most first. */
  readonly packages: readonly string[];
  /** The manifests whose `name`, `exports`, `main` or `type` moved what their importers load. */
  readonly moved: readonly string[];
  /** How many repository files the install changed whole. */
  readonly reached: number;
  /**
   * Each file the install changed whole, in code-unit order, with the chain
   * from the bumped package to the one it imports when a bump reached it. A
   * test's reason names a region of such a file, which the diff never touched.
   */
  readonly files: readonly { readonly file: string; readonly through?: readonly string[] }[];
  /** The sentences naming all of it, among the notes. */
  readonly says: readonly string[];
}

const NOTHING: BeyondReach = { files: [], unplaced: [], traced: [], chains: new Map() };

/**
 * What the install moved, as files. Nothing for no install to compare; an
 * install that cannot be compared names nothing either, and the caller says so.
 */
export function beyondOf(relations: Relations | undefined, install: InstallDiff | undefined): BeyondReach {
  if (relations === undefined || install === undefined || 'whole' in install) return NOTHING;
  return beyondReach(relations, install);
}

/**
 * The diff with each of `files` changed whole. A file the diff already changed
 * loses its hunks: whole is what the install made of it, and a selector that
 * read both would answer for the hunks alone.
 */
export function withWhole(diff: string, files: readonly string[]): string {
  if (files.length === 0) return diff;
  return [withoutFiles(diff, files), ...files.map(wholeEntry)].join('\n');
}
