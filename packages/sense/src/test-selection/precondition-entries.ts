/**
 * Whether what `preconditions` names can be read as files.
 *
 * An entry is digested when the run ends, so one that cannot be read fails a
 * run whose tests all passed. It is read here instead, when the runner announces
 * the run and before any test starts: a command that only loads the
 * configuration announces nothing and is never asked.
 */

// compass: variance-authority.reach

import { digestsOnDisk } from '../text-digests.js';

/**
 * Refuses every file the run could not digest when it ends, naming them all.
 * Read as one set, the way the run reads it. Nothing declared asks nothing, so
 * it needs no addon.
 */
export function refuseUnreadable(files: readonly string[]): void {
  if (files.length === 0) return;
  const digests = digestsOnDisk(files);
  const unread = files.filter((file) => !digests.has(file));
  if (unread.length === 0) return;
  throw new Error(
    `preconditions names ${unread.join(', ')}, which cannot be read as a file. Each entry is the path of one file that exists before the run starts: ` +
      'name each file of a glob or a directory, and write a generated file before the runner starts; a file a test writes during the run is not a precondition.',
  );
}
