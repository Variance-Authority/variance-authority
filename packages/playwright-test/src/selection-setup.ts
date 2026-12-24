/**
 * The `globalSetup` `withTestSelection` adds when the run selects: it reads the
 * selection before Playwright collects a file, so `testIgnore` can drop what it
 * skips. See `file-selection.ts`.
 */

// compass: variance-authority.reach

import { fileSelection } from './file-selection.js';
import type { PlaywrightShard } from './whole-file-shard.js';

/** Playwright passes the configuration it resolved: a shard set on the command line, inside the wrap or outside it is there. */
export default async function readSelection(resolved: { readonly shard: PlaywrightShard | null }): Promise<void> {
  const asked = fileSelection();
  if (asked === undefined || asked.selection !== undefined) return;
  // This seam cuts no case, so a file that runs, runs whole.
  const { cases: _, ...selection } = await asked.read(resolved.shard !== null);
  asked.selection = selection;
}
