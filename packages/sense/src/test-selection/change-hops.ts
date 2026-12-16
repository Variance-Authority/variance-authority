/**
 * How many imports a test file is from what changed since the record its run is
 * ordered by was taken: a diff of names, and one walk of the source index held.
 *
 * It decides only which file starts first, so nothing is brought up to date for
 * it. An index that is behind misplaces a file, and a missing one, as a commit
 * this clone does not hold, leaves the files in order of time alone.
 */

// compass: variance-authority.reach

import { gitRead } from '../git-plain.js';
import type { SuiteTimes } from './suite-selection.js';

/** Imports between a repository-relative file and the nearest change, 0 for a changed file; `undefined` when none connect them. */
export type ChangeHops = (file: string) => number | undefined;

/**
 * The hops from what the working tree at the repository root `root` changed
 * since `times` were recorded, or `undefined` when they cannot be read. A file
 * git does not track is not asked for: what imports a new one changed with it.
 */
export async function changeHops(root: string, times: SuiteTimes): Promise<ChangeHops | undefined> {
  if ('unread' in times || times.commit === undefined) return undefined;
  try {
    // Loaded by the run that orders, not by every configuration that names the seam.
    const { sourceTreeOf } = await import('../source-tree.js');
    const tree = await sourceTreeOf(root);
    if (tree === null) return undefined;
    const changed = gitRead(root, ['diff', '--name-only', '--no-ext-diff', '--no-renames', '-z', times.commit, '--']).split('\0').filter((file) => file !== '');
    const walk = tree.walk(changed, true);
    return (file) => {
      const links = walk.chain(file).length;
      return links === 0 ? undefined : links - 1;
    };
  } catch {
    return undefined;
  }
}
