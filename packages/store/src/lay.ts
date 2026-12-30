// compass: variance-authority.retention

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { orAbsent } from './absent.js';
import { heldByAnother, placedForIn } from './claims.js';
import { isRecord, walk } from './held.js';
import { copyPair, rawRecord, type Places } from './pair.js';

/** What {@link layBaselines} did. */
export interface Laid {
  /** How many baselines went in. */
  readonly laid: number;
  /**
   * Whether the store held any baseline of its own: one an earlier run laid
   * there is not. Absent when it could not be listed.
   */
  readonly overAny?: boolean;
}

/**
 * Copy every baseline under `layer` over the store at `root`, or answer
 * `undefined` when `layer` holds none.
 *
 * Both must place by one `baselines.path`. The files are copied rather than
 * read through a second store: a lookup falls back from a subject's own path to
 * an old layout's and to another engine's, and two stores asked in turn would
 * answer with the first one's fallback over the second one's own baseline.
 *
 * A path another key holds is left as it is, as `put` refuses it in a store
 * opened without `projects`. The laid subject's lookup there refuses and names
 * both, where a throw here would stop every other subject too.
 */
export async function layBaselines(layer: string, root: string, recordRoot: string = root): Promise<Laid | undefined> {
  let laid = 0;
  let over: { readonly any?: boolean } | undefined;
  for await (const { directory, under, entries } of walk(layer, () => true)) {
    for (const entry of entries) {
      if (!isRecord(entry)) continue;
      // Asked before the first one goes in, and only when there is one.
      over ??= await holdsItsOwn(recordRoot, layer).then((any) => ({ any }), () => ({}));
      const leaf = entry.name.slice(0, -'.json'.length);
      const from: Places = { image: join(directory, leaf), record: join(directory, leaf) };
      const to: Places = { image: join(root, under, leaf), record: join(recordRoot, under, leaf) };
      const placed = placedForIn(await rawRecord(from));
      if (placed !== undefined && heldByAnother(placedForIn(await rawRecord(to)), placed)) continue;
      await copyPair(from, to);
      laid += 1;
    }
  }
  return over === undefined ? undefined : { laid, ...(over.any === undefined ? {} : { overAny: over.any }) };
}

/**
 * Whether any record under `recordRoot` is not a copy of the layer's. Two runs
 * in one checkout lay the same baselines twice, and the second must not read
 * the first one's copies as a store that was restored.
 */
async function holdsItsOwn(recordRoot: string, layer: string): Promise<boolean> {
  const text = (path: string): Promise<string | null> => orAbsent(() => readFile(path, 'utf8'), path);
  for await (const { directory, under, entries } of walk(recordRoot, () => true)) {
    for (const entry of entries) {
      if (!isRecord(entry)) continue;
      if ((await text(join(directory, entry.name))) !== (await text(join(layer, under, entry.name)))) return true;
    }
  }
  return false;
}
