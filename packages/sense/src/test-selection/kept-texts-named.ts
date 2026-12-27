/**
 * Which kept texts (`kept-texts.ts`) the records still name: a landing drops the
 * others, and a worktree copies those its first record needs.
 */

// compass: variance-authority.reach

import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { native } from '../addon.js';
import { digestString } from '../digest.js';
import { everyDirectoryIn, recordPlaces, workDirectory } from './cache-layers.js';
import { commitRunsFile } from './commit-runs-read.js';
import { keepText } from './kept-texts.js';
import { writeCoverageBytes } from './record-bytes.js';

/**
 * Drop the texts of the layer at `top` that no record names, after a run landed
 * in `coverageFile`. The records are the layer's own, those of each worktree
 * whose layer is in this cache, and each that landed here from outside it.
 *
 * Never throws. A record that cannot be read may name any text, so none is
 * dropped, and the warning names it.
 */
export async function dropUnnamedTexts(top: string, coverageFile: string): Promise<void> {
  const addon = native();
  if (addon?.keptDigests === undefined || addon.digestsNamed === undefined || addon.emptyTexts === undefined) return;
  try {
    // Listed before any record is looked for: a text kept meanwhile is not looked at.
    const digests = addon.keptDigests([top]);
    if (digests.length === 0) return;
    const records = await recordsOver(top, resolve(coverageFile));
    const named = new Set(addon.digestsNamed(digests, records, records.map(commitRunsFile)));
    addon.emptyTexts(top, digests.filter((digest) => !named.has(digest)));
  } catch (error) {
    console.warn(`variance-authority: the run is recorded, and no text kept for an earlier run was dropped: ${(error as Error).message}`);
  }
}

/** Every record that may name a text of the layer at `top`, `landed` among them from now on. */
async function recordsOver(top: string, landed: string): Promise<string[]> {
  const work = workDirectory(top);
  const layers = [top, ...(await everyDirectoryIn(work)).map((name) => join(work, name))];
  const places = await Promise.all(layers.map((layer) => recordPlaces(layer, everyDirectoryIn)));
  const inside = places.flat().map((place) => join(place, 'coverage.bin'));
  // A record outside the cache is found by a note of its path alone.
  const notes = join(top, '.outside');
  if (!inside.includes(landed)) {
    const note = join(notes, digestString(landed).replace(/^[^:]+:/u, ''), 'path');
    await writeCoverageBytes(note, Buffer.from(landed));
  }
  const outside = (await everyDirectoryIn(notes)).map((name) => readFile(join(notes, name, 'path'), 'utf8'));
  return [...inside, ...(await Promise.all(outside))];
}

/**
 * Copy from the layer at `base` to the one at `top` each text that the record
 * at `coverageFile` or its runs record names: `base` drops a text once its own
 * records no longer name it, and does not know of a record copied out of it.
 */
export async function copyNamedTexts(base: string, top: string, coverageFile: string): Promise<void> {
  const addon = native();
  if (addon?.keptDigests === undefined || addon.digestsNamed === undefined || addon.keptText === undefined) return;
  for (const digest of addon.digestsNamed(addon.keptDigests([base]), [coverageFile], [commitRunsFile(coverageFile)])) {
    const text = addon.keptText([base], digest);
    if (text !== null && !(await keepText(top, digest, text))) {
      console.warn(`variance-authority: a text this checkout's first record names could not be kept in ${top}.`);
    }
  }
}
