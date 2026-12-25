/**
 * The edges a file taken away leaves behind it.
 *
 * The index resolves an import, and an `import.meta.glob` pattern, over the
 * files that are there, so it drops the edge to a file the moment that file is
 * deleted, untracked or renamed, and the module that would load it looks
 * unrelated to the change. Each is asked again here with the changed files in
 * the tree. The answer for a file the index does list is the edge its module
 * already holds, of the same kind, so nothing is added for it, and an import
 * that names no changed file adds nothing, however long it has been broken.
 */

// compass: variance-authority.reach.source-index

import type { FileRecord } from '@variance-authority/core/relate';
import { native } from './addon.js';
import { CODE_EXTENSIONS } from './language.js';
import type { ChangedImport } from './native-source-index.js';

/** `records` of the index at `index` of the checkout at `root`, each module holding an edge to every one of the `changed` files it could load. */
export async function withChangedMatches(
  root: string,
  index: string,
  records: readonly FileRecord[],
  changed: readonly string[],
): Promise<readonly FileRecord[]> {
  if (changed.length === 0) return records;
  const found = await native()?.changedImporters(root, index, [...changed], CODE_EXTENSIONS);
  // The records came from this index, so no answer is a fault and not an absence of importers: read as none, it would skip a test.
  if (found == null) throw new Error(`the source index at ${index} could not be asked which modules load the changed files`);
  if (found.length === 0) return records;
  const byFile = new Map<string, ChangedImport[]>();
  for (const edge of found) byFile.set(edge.file, [...(byFile.get(edge.file) ?? []), edge]);
  return records.map((record) => {
    const more = byFile.get(record.file);
    if (more === undefined) return record;
    const held = record.edges ?? [];
    const lost = more.filter((edge) => !held.some((it) => it.to === edge.to && it.kind === edge.kind));
    return { ...record, edges: [...held, ...lost.map(({ to, kind, possible }) => (possible === true ? { to, kind, possible } : { to, kind }))] };
  });
}
