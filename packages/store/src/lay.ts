// compass: variance-authority.retention

import { heldByAnother, placedForIn } from './claims.js';
import { holdsAny, recordPaths } from './held.js';
import { copyPair, placesUnder, rawRecord } from './pair.js';

/** What {@link layBaselines} did. */
export interface Laid {
  /** How many baselines went in. */
  readonly laid: number;
  /**
   * Whether the store held any baseline before the first one went in, one an
   * earlier lay left there included. Absent when that could not be told.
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
  const accepted = placesUnder(layer);
  const stored = placesUnder(root, recordRoot);
  let laid = 0;
  let over: { readonly any?: boolean } | undefined;
  // Every directory: a layer holds what was accepted and no render cache, so a
  // name a store in use is not searched in is a subject's here.
  for await (const path of recordPaths(layer, () => true)) {
    // Asked before the first one goes in, and only when there is one.
    over ??= await holdsAny(recordRoot).then((any) => ({ any }), () => ({}));
    const placed = placedForIn(await rawRecord(accepted(path)));
    if (placed !== undefined && heldByAnother(placedForIn(await rawRecord(stored(path))), placed)) continue;
    await copyPair(accepted(path), stored(path));
    laid += 1;
  }
  return over === undefined ? undefined : { laid, ...(over.any === undefined ? {} : { overAny: over.any }) };
}
