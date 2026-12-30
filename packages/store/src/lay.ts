// compass: variance-authority.retention

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { heldByAnother, placedForIn } from './claims.js';
import { holdsAny, isRecord, walk } from './held.js';
import { KEPT, imageOf, rawRecord, replacePair, type Places } from './pair.js';

/** What {@link layBaselines} did. */
export interface Laid {
  /** How many baselines went in. */
  readonly laid: number;
  /** Whether the store held any baseline before they did. Absent when it could not be listed. */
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
    const files = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
    for (const entry of entries) {
      if (!isRecord(entry)) continue;
      // Asked before the first one goes in, and only when there is one.
      over ??= await holdsAny(recordRoot).then((any) => ({ any }), () => ({}));
      const leaf = entry.name.slice(0, -'.json'.length);
      const from: Places = { image: join(directory, leaf), record: join(directory, leaf) };
      const to: Places = { image: join(root, under, leaf), record: join(recordRoot, under, leaf) };
      const placed = placedForIn(await rawRecord(from));
      if (placed !== undefined && heldByAnother(placedForIn(await rawRecord(to)), placed)) continue;

      const as = KEPT.find((one) => files.has(`${leaf}.${one}`));
      const image = as === undefined ? undefined : { as, bytes: await readFile(imageOf(from, as)) };
      await replacePair(to, await readFile(`${from.record}.json`, 'utf8'), image);
      laid += 1;
    }
  }
  return over === undefined ? undefined : { laid, ...(over.any === undefined ? {} : { overAny: over.any }) };
}
