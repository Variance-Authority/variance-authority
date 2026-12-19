// compass: variance-authority.reach.relations
/**
 * The unmerged work beside this checkout, by package: every change of the repository for the
 * live Map's pane, and for the page of `variance view --concurrent` only the changes that edit a
 * package this checkout's change edits.
 *
 * Neither reads a record, the history or a share. A checkout that keeps a code map draws them on
 * it; one that keeps none, as a worktree just cut, places them by the manifests above the files
 * they edit, so nothing repository-sized is built or fetched to answer.
 */

import type { DrawnMap, MapPackage, ViewConcurrent, ViewMap } from '@variance-authority/report/map';
import { packagesHolding, unmergedTouching, type HoldingPackage, type TouchingPlace } from '@variance-authority/sense';
import { unmergedOf } from '@variance-authority/help/tools';
import { messageOf } from '../config-values.js';
import type { MainlineRead } from './mainline-selected.js';
import { spelledFrom, topLevel } from './since.js';
import { filesHeld } from './view-map-read.js';

/** The unmerged work read beside `line` at the moment `now`, and the map it is placed on: `map` where one is kept, else the packages holding its files. */
export async function readConcurrent(root: string, line: MainlineRead, now: number, map: ViewMap): Promise<{ readonly concurrent: ViewConcurrent; readonly map: ViewMap }> {
  return placed(root, line, now, map, (read) => unmergedOf(root, read));
}

/**
 * The unmerged changes that edit a package this checkout's change edits, read beside `line` at
 * the moment `now`, and the map they are placed on. A remote branch is one only when its tip
 * is no older than `since` milliseconds before `now`: an older one is no concurrent work.
 */
export async function readTouching(root: string, line: MainlineRead, now: number, since: number, map: ViewMap): Promise<{ readonly concurrent: ViewConcurrent; readonly map: ViewMap }> {
  return placed(root, line, now, map, (read) => {
    const { scope, changes, stale, unread } = unmergedTouching(root, read.ref, Math.floor((now - since) / 1000));
    return {
      changes: changes.map(({ places, here, files }) => ({ places: places.map(touchingPlace), here, files })),
      missed: [...unread.map((path) => `worktree ${path} could not be read`), 'a pull request from a fork has no branch in this clone, and is not read'],
      ...(scope.length === 0 ? {} : { touching: { scope: scope.length, days: Math.round(since / 86_400_000), stale } }),
    };
  }, true);
}

/** What one reading of unmerged work said: each change with its places named, and the sentences for what it missed. */
interface Said {
  readonly changes: readonly { readonly places: readonly string[]; readonly here: boolean; readonly files: readonly string[] }[];
  readonly missed: readonly string[];
  /** Absent where every change was read; for a checkout that changes nothing, absent too, and the page says so. */
  readonly touching?: { readonly scope: number; readonly days: number; readonly stale: number };
}

/**
 * The changes `read` says, beside the mainline `line`, placed on `map` or, where none is kept, on
 * the packages holding their files; when `touching`, a reading of no scope is a checkout that
 * changes nothing, and the page says so.
 */
async function placed(root: string, line: MainlineRead, now: number, map: ViewMap, read: (line: Exclude<MainlineRead, { readonly unread: string }>) => Said, touching = false): Promise<{ readonly concurrent: ViewConcurrent; readonly map: ViewMap }> {
  if ('unread' in line) return { concurrent: { unread: line.unread }, map };
  // Only the page of its own draws a map from the manifests: the live Map keeps the one it was given, unread included.
  if (!touching && 'unread' in map) return { concurrent: { unread: map.unread }, map };
  try {
    const said = read(line);
    if (touching && said.touching === undefined) return { concurrent: { unread: `this checkout changes nothing from ${line.spoken}, so no other change can touch it` }, map };
    const spelled = spelledFrom(root, (await topLevel(root)) ?? root);
    const edited = said.changes.map(({ places, here, files }) => ({ places: here ? [...places, 'this checkout'] : places, files: files.map(spelled) }));
    const files = [...new Set(edited.flatMap((change) => change.files))];
    const drawn = 'unread' in map ? manifestMap(root, files) : map;
    return {
      map: drawn,
      concurrent: {
        at: new Date(now).toISOString(),
        mainline: line.spoken,
        changes: edited.map(({ places, files: own }) => ({ places, files: Object.fromEntries(filesHeld(drawn, own).held) })),
        outside: filesHeld(drawn, files).outside,
        missed: said.missed,
        ...(said.touching === undefined ? {} : { touching: said.touching }),
      },
    };
  } catch (error) {
    return { concurrent: { unread: messageOf(error) }, map };
  }
}

/** A place as the page names it: `worktree <path> (<branch>)`, or `branch origin/fix`. */
function touchingPlace(place: TouchingPlace): string {
  if (place.kind === 'branch') return `branch ${place.ref.replace(/^refs\/remotes\//u, '')}`;
  return `worktree ${place.path}${place.branch === undefined ? '' : ` (${place.branch})`}`;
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
