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

import { changedAndNew, changedFiles, gitReading } from '../git-plain.js';
import { installed } from './selection-environment.js';
import type { SuiteTimes } from './suite-selection.js';

/** Imports between a repository-relative file and the nearest change, 0 for a changed file; `undefined` when none connect them. */
export type ChangeHops = ((file: string) => number | undefined) | { readonly unread: string };

/**
 * The hops from what the working tree at the repository root `root` changed,
 * new files included, or why they cannot be read. The change starts at the
 * commit of `times`, or where the branch left its mainline when a run on the
 * branch moved them past it, which the cli that `from` resolves works out.
 * Where nothing has changed since, as on a mainline build whose own commit a
 * merge queue recorded, the change is what that commit brought.
 */
export async function changeHops(root: string, times: SuiteTimes, from: string = root): Promise<ChangeHops> {
  if ('unread' in times) return { unread: 'no times were read' };
  const { commit } = times;
  if (commit === undefined) return { unread: 'the record names no commit' };
  try {
    // Loaded by the run that orders, not by every configuration that names the seam.
    const { sourceTreeOf } = await import('../source-tree.js');
    const tree = await sourceTreeOf(root);
    if (tree === null) return { unread: 'no source index is published; run `variance index`' };
    const start = (await (await installed(from))?.changeStart?.({ root, commit })) ?? commit;
    const since = await changedAndNew(root, start);
    const brought = since.length === 0 ? await broughtBy(root, start) : since;
    if (brought === undefined) return { unread: `nothing differs from ${start.slice(0, 12)}, and this clone does not hold its parent` };
    const changed = new Set(brought);
    if (changed.size === 0) return { unread: `nothing differs from ${start.slice(0, 12)}` };
    const walk = tree.loaders([...changed]);
    return (file) => {
      // A new file may not be in the index yet.
      if (changed.has(file)) return 0;
      const links = walk.chain(file).length;
      return links === 0 ? undefined : links - 1;
    };
  } catch (error) {
    return { unread: (error instanceof Error ? error.message : String(error)).trim().split('\n').at(-1)! };
  }
}

/** What `commit`, which the working tree holds unchanged, brought over its first parent; `undefined` where this clone holds no parent of it. */
async function broughtBy(root: string, commit: string): Promise<readonly string[] | undefined> {
  const parent = await gitReading(root, ['rev-parse', '--verify', '--quiet', `${commit}^1`]).catch((error: { readonly code?: unknown }) => {
    // Under `--quiet`, 1 is git's answer that there is none. Anything else is git failing.
    if (error.code === 1) return undefined;
    throw error;
  });
  return parent === undefined ? undefined : changedFiles(root, parent.trim());
}
