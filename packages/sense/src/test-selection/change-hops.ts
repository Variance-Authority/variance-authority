/**
 * How many imports a test file is from what changed since the record its run is
 * ordered by was taken: a diff of names, and one walk of the source index held.
 *
 * It decides only which file starts first, so nothing is brought up to date for
 * it. An index that is behind misplaces a file. Distances that cannot be read
 * are the reason why, which the run says, and its files start by time alone.
 * An import of a type is not followed: a run loads nothing through it.
 */

// compass: variance-authority.reach

import { gitRead } from '../git-plain.js';
import type { SuiteTimes } from './suite-selection.js';

/** Imports between a repository-relative file and the nearest change, 0 for a changed file; `undefined` when none connect them. */
export type ChangeHops = ((file: string) => number | undefined) | { readonly unread: string };

/**
 * The hops from what the working tree at the repository root `root` changed
 * since the start `times` name, or why they cannot be read. A file
 * git does not track is not asked for: what imports a new one changed with it.
 */
export async function changeHops(root: string, times: SuiteTimes): Promise<ChangeHops> {
  if ('unread' in times) return { unread: 'no times were read' };
  const from = times.from ?? times.commit;
  if (from === undefined) return { unread: 'the record names no commit' };
  try {
    // Loaded by the run that orders, not by every configuration that names the seam.
    const { sourceTreeOf } = await import('../source-tree.js');
    const tree = await sourceTreeOf(root);
    if (tree === null) return { unread: 'no source index is published; run `variance index`' };
    const changed = gitRead(root, ['diff', '--name-only', '--no-ext-diff', '--no-renames', '-z', from, '--']).split('\0').filter((file) => file !== '');
    const walk = tree.walk(changed, true, true);
    return (file) => {
      const links = walk.chain(file).length;
      return links === 0 ? undefined : links - 1;
    };
  } catch (error) {
    return { unread: (error instanceof Error ? error.message : String(error)).trim().split('\n').at(-1)! };
  }
}
