/**
 * The edges a deleted file leaves behind it.
 *
 * An `import.meta.glob` pattern is resolved over the files that are there, so
 * the index drops the edge to a match the moment it is deleted, and the module
 * that would load it looks unrelated to the change. An `import` keeps its
 * specifier's target; a pattern keeps only itself, so it is asked again here.
 */

// compass: variance-authority.reach.source-index

import type { FileRecord } from '@variance-authority/core/relate';
import { native } from './addon.js';
import type { GlobImport } from './native-source-index.js';

/** `records` of the index at `index`, each module holding an edge to every one of the `deleted` files its patterns match. */
export async function withDeletedMatches(
  index: string,
  records: readonly FileRecord[],
  deleted: readonly string[],
): Promise<readonly FileRecord[]> {
  if (deleted.length === 0) return records;
  const found = await native()?.globImporters(index, [...deleted]);
  // The records came from this index, so no answer is a fault and not an absence of patterns: read as none, it would skip a test.
  if (found == null) throw new Error(`the source index at ${index} could not be asked which globs match the deleted files`);
  if (found.length === 0) return records;
  const byFile = new Map<string, GlobImport[]>();
  for (const edge of found) byFile.set(edge.file, [...(byFile.get(edge.file) ?? []), edge]);
  return records.map((record) => {
    const more = byFile.get(record.file);
    return more === undefined ? record : { ...record, edges: [...(record.edges ?? []), ...more.map(({ to, kind }) => ({ to, kind }))] };
  });
}
