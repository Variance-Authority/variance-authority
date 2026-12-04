import { NONE } from '@variance-authority/core/segment';
import type { Sections } from './store-layout.js';

// compass: variance-authority.report.agent-surface

/**
 * What one store's entries are joined into at read time: who imports each, how
 * often, and the order an opening lists them in. No row stores these, because
 * each is counted across the sites other files own; `help_symbol_rows.rs`
 * counts them the same way in the addon.
 */
export interface Joined {
  /** The other packages whose sites import entry `row`, each once, in the order its sites name them. */
  usedBy(row: number): readonly string[];
  /** How many other packages import entry `row`, short of naming them. */
  usedByCount(row: number): number;
  /** How many places import entry `row` by its published path: its sites, those through `default` apart. */
  uses(row: number): number;
  /** The entry rows of opening `row`: by how many other packages import them, then how often, then by name. */
  entriesOf(opening: number): readonly number[];
}

/** The read-time figures of one store's rows. */
export function joinedOf({ u32, string }: Sections): Joined {
  const sitesOff = u32('pub.sitesOff');
  const useBy = u32('use.by');
  const pubName = u32('pub.name');
  const entryOff = u32('open.entryOff');
  const openOff = u32('pkg.openOff');
  const pkgName = u32('pkg.name');

  /** The pooled name of the package entry `row` is published by: a string lives once in the pool. */
  const ownerOf = (row: number): number => pkgName[last(openOff, last(entryOff, row))] ?? NONE;
  /** The pooled ids of the other packages entry `row` is imported from, each once, in site order. */
  const others = (row: number): number[] => {
    const owner = ownerOf(row);
    const seen = new Set<number>();
    for (let site = sitesOff[row] ?? 0; site < (sitesOff[row + 1] ?? 0); site += 1) {
      const by = useBy[site] ?? NONE;
      if (by !== owner) seen.add(by);
    }
    return [...seen];
  };
  const uses = (row: number): number => (sitesOff[row + 1] ?? 0) - (sitesOff[row] ?? 0);
  return {
    usedBy: (row) => others(row).map(string),
    usedByCount: (row) => others(row).length,
    uses,
    entriesOf(opening) {
      const ranked: { readonly row: number; readonly by: number; readonly uses: number; readonly name: number }[] = [];
      for (let row = entryOff[opening] ?? 0; row < (entryOff[opening + 1] ?? 0); row += 1) {
        ranked.push({ row, by: others(row).length, uses: uses(row), name: pubName[row] ?? NONE });
      }
      // A name's id is its place in code units, so ids order names as their text does.
      ranked.sort((a, b) => b.by - a.by || b.uses - a.uses || a.name - b.name);
      return ranked.map((held) => held.row);
    },
  };
}

/** The last place in the ascending offsets `off` that starts at or before `row`. */
function last(off: Uint32Array, row: number): number {
  let low = 0;
  let high = off.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >>> 1;
    if ((off[middle] ?? 0) <= row) low = middle;
    else high = middle - 1;
  }
  return low;
}
