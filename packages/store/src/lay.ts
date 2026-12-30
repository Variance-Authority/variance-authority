// compass: variance-authority.retention

import { copyFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { placedForIn, samePlace } from './claims.js';
import { holdsAny, isRecord, walk } from './held.js';
import { KEPT, imageOf, rawRecord, type Places } from './pair.js';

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
 * A path whose record names another subject is left as it is, for the reason
 * `put` refuses it. The laid subject's lookup then refuses and names both,
 * where a throw here would stop every other subject too.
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
      const [ours, theirs] = [placedForIn(await rawRecord(from)), placedForIn(await rawRecord(to))];
      if (ours !== undefined && theirs !== undefined && !samePlace(ours, theirs)) continue;

      await mkdir(dirname(to.image), { recursive: true });
      await mkdir(dirname(to.record), { recursive: true });
      for (const as of KEPT) {
        // An image left from the baseline this replaces would contradict its record.
        if (files.has(`${leaf}.${as}`)) await copyFile(imageOf(from, as), imageOf(to, as));
        else await rm(imageOf(to, as), { force: true });
      }
      await copyFile(`${from.record}.json`, `${to.record}.json`);
      laid += 1;
    }
  }
  return over === undefined ? undefined : { laid, ...(over.any === undefined ? {} : { overAny: over.any }) };
}
