// compass: variance-authority.retention

import { readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { orAbsent } from './absent.js';
import { heldByAnother, placedForIn } from './claims.js';
import { holdsAny, isRecord, walk } from './held.js';
import { copyPair, rawRecord, type Places } from './pair.js';

/** What {@link layBaselines} did. */
export interface Laid {
  /** How many baselines went in. */
  readonly laid: number;
  /**
   * Whether the store held any baseline of its own: one an earlier run laid
   * there is not. Absent when that could not be told.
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
      over ??= await heldItsOwn(recordRoot, layer).then((any) => ({ any }), () => ({}));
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
 * Whether the store held a baseline of its own before this lay.
 *
 * Two runs in one checkout lay the same baselines twice, and the second must
 * not read the first one's copies as a store that was restored. A restored
 * baseline can equal the accepted one, so the records alone do not say which
 * they are: a lay over an empty store leaves a mark beside the layer, outside
 * what is carried with it, and only under that mark is a copy not the store's.
 */
async function heldItsOwn(recordRoot: string, layer: string): Promise<boolean> {
  const mark = `${layer}.laid-over-nothing`;
  if (!(await holdsAny(recordRoot))) {
    await writeFile(mark, '');
    return false;
  }
  if ((await orAbsent(() => stat(mark), mark)) === null) return true;
  if (!(await holdsMoreThan(layer, recordRoot))) return false;
  await rm(mark, { force: true });
  return true;
}

/** Whether any record under `recordRoot` is not a copy of the layer's. */
async function holdsMoreThan(layer: string, recordRoot: string): Promise<boolean> {
  const text = (path: string): Promise<string | null> => orAbsent(() => readFile(path, 'utf8'), path);
  for await (const { directory, under, entries } of walk(recordRoot, () => true)) {
    for (const entry of entries) {
      if (!isRecord(entry)) continue;
      if ((await text(join(directory, entry.name))) !== (await text(join(layer, under, entry.name)))) return true;
    }
  }
  return false;
}
