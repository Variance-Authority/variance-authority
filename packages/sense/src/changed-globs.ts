/**
 * The edges a file taken away leaves behind it.
 *
 * An `import.meta.glob` pattern is resolved over the files that are there, so
 * the index drops the edge to a file the moment it is deleted, untracked or
 * renamed, and the module that would load it looks unrelated to the change. An
 * `import` keeps its specifier's target; a pattern keeps only itself, so it is
 * asked again here, for every changed file: which of them the index still lists
 * is not the disk's to say. The answer for a file it does list is the edge its
 * module already holds, of the same kind, so nothing is added for it.
 */

// compass: variance-authority.reach.source-index

import type { FileRecord } from '@variance-authority/core/relate';
import { native } from './addon.js';
import { CODE_EXTENSIONS } from './language.js';
import type { GlobImport } from './native-source-index.js';

/** `records` of the index at `index`, each module holding an edge to every one of the `changed` files its patterns could load. */
export async function withChangedMatches(
  index: string,
  records: readonly FileRecord[],
  changed: readonly string[],
): Promise<readonly FileRecord[]> {
  if (changed.length === 0) return records;
  const found = await native()?.globImporters(index, [...changed], CODE_EXTENSIONS);
  // The records came from this index, so no answer is a fault and not an absence of patterns: read as none, it would skip a test.
  if (found == null) throw new Error(`the source index at ${index} could not be asked which globs match the changed files`);
  if (found.length === 0) return records;
  const byFile = new Map<string, GlobImport[]>();
  for (const edge of found) byFile.set(edge.file, [...(byFile.get(edge.file) ?? []), edge]);
  return records.map((record) => {
    const more = byFile.get(record.file);
    if (more === undefined) return record;
    const held = record.edges ?? [];
    const lost = more.filter((edge) => !held.some((it) => it.to === edge.to && it.kind === edge.kind));
    return { ...record, edges: [...held, ...lost.map(({ to, kind }) => ({ to, kind, possible: true as const }))] };
  });
}
