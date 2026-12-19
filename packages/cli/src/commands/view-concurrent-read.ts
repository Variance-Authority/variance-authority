// compass: variance-authority.reach.relations
/**
 * The page of `variance view --concurrent`: every unmerged change of the repository, by package.
 *
 * It reads the other worktrees and the open proposals and nothing else: no record, no history,
 * no share. A checkout that keeps a code map draws them on it; one that keeps none, as a worktree
 * just cut, places them by the manifests above the files they edit, so nothing repository-sized
 * is built or fetched to answer.
 */

import type { DrawnMap, MapPackage, ViewConcurrent, ViewMap } from '@variance-authority/report/map';
import { packagesHolding, type HoldingPackage } from '@variance-authority/sense';
import { unmergedOf } from '@variance-authority/help/tools';
import { messageOf } from '../config-values.js';
import type { MainlineRead } from './mainline-selected.js';
import { spelledFrom, topLevel } from './since.js';
import { filesHeld } from './view-map-read.js';

/** The unmerged work read beside `line` at the moment `now`, and the map it is placed on: `map` where one is kept, else the packages holding its files. */
export async function readConcurrent(root: string, line: MainlineRead, now: number, map: ViewMap): Promise<{ readonly concurrent: ViewConcurrent; readonly map: ViewMap }> {
  if ('unread' in line) return { concurrent: { unread: line.unread }, map };
  try {
    const { changes, missed } = unmergedOf(root, line);
    const spelled = spelledFrom(root, (await topLevel(root)) ?? root);
    const edited = changes.map(({ places, here, files }) => ({ places: here ? [...places, 'this checkout'] : places, files: files.map(spelled) }));
    const files = [...new Set(edited.flatMap((change) => change.files))];
    const drawn = 'unread' in map ? manifestMap(root, files) : map;
    return {
      map: drawn,
      concurrent: {
        at: new Date(now).toISOString(),
        mainline: line.spoken,
        changes: edited.map(({ places, files: own }) => ({ places, files: Object.fromEntries(filesHeld(drawn, own).held) })),
        outside: filesHeld(drawn, files).outside,
        missed,
      },
    };
  } catch (error) {
    return { concurrent: { unread: messageOf(error) }, map };
  }
}

/**
 * The packages holding `files`, as their manifests declare them, each a layer above the highest
 * of them it takes. It is no picture of the source index, so nothing in it can be out of date.
 */
function manifestMap(root: string, files: readonly string[]): DrawnMap {
  const held = packagesHolding(root, files.filter((file) => !file.startsWith('../')));
  const byName = new Map(held.map((one) => [one.name, one]));
  const layers = new Map<string, number>();
  const layerOf = (one: HoldingPackage, through: ReadonlySet<string>): number => {
    const known = layers.get(one.name);
    if (known !== undefined) return known;
    const taken = one.takes.flatMap((name) => {
      const other = byName.get(name);
      return other === undefined || through.has(name) ? [] : [layerOf(other, new Set([...through, one.name]))];
    });
    const layer = 1 + Math.max(0, ...taken);
    layers.set(one.name, layer);
    return layer;
  };
  const packages = held.map((one): MapPackage => ({
    package: one.name,
    directory: one.directory,
    layer: layerOf(one, new Set([one.name])),
    takes: one.takes.filter((name) => byName.has(name)),
  }));
  return { current: true, areas: [], roles: [], packages };
}
