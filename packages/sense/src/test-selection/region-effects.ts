// compass: variance-authority.reach
/**
 * What each function of the asked files does that no test can see from
 * outside it, read by the addon (`native/src/region_effects.rs`) from the text
 * on disk: only the files `grow` was asked about, never the source index. A
 * file that is not read, or that the addon cannot parse, is left out.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { native } from '../addon.js';
import { whyAbsent } from './native-modules.js';
import type { RegionEffects } from './grow-area.js';

/** Each of `files` under `root` with its functions that write module state or read the clock, a random source or `fetch` directly. */
export function regionEffects(root: string, files: readonly string[]): ReadonlyMap<string, readonly RegionEffects[]> {
  const read = native()?.regionEffects;
  if (read === undefined) throw new Error(`reading what a region does requires the Sense native addon: ${whyAbsent('regionEffects')}`);
  const found = new Map<string, readonly RegionEffects[]>();
  for (const file of files) {
    let source: string;
    try {
      source = readFileSync(join(root, file), 'utf8');
    } catch {
      continue;
    }
    const effects = read(source, file);
    if (effects !== null) found.set(file, effects);
  }
  return found;
}
