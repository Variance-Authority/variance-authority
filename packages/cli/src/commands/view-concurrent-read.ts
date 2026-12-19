// compass: variance-authority.reach.relations
/**
 * The unmerged work beside this checkout, by package: every change of the repository for the
 * live Map's pane, and for the page of `variance view --concurrent` only the changes that edit a
 * package this checkout's change edits.
 *
 * Neither reads a record, the history or a share. The live Map places them on its code map; the
 * page of its own places them by the manifests above the files they edit, warm or cold, so
 * nothing repository-sized is built, read or fetched to answer.
 */

import type { DrawnMap, MapPackage, ViewConcurrent, ViewMap } from '@variance-authority/report/map';
import { packagesHolding, unmergedTouching, type TouchingPlace } from '@variance-authority/sense';
import { unmergedOf } from '@variance-authority/help/tools';
import { messageOf } from '../config-values.js';
import type { MainlineRead } from './mainline-selected.js';
import { spelledFrom, topLevel } from './since.js';
import { filesHeld } from './view-map-read.js';

/** The unmerged work read beside `line` at the moment `now`, and the map it is placed on: `map` where one is kept, else the packages holding its files. */
export async function readConcurrent(root: string, line: MainlineRead, now: number, map: ViewMap): Promise<{ readonly concurrent: ViewConcurrent; readonly map: ViewMap }> {
  // Only the page of its own draws a map from the manifests: the live Map keeps the one it was given, unread included.
  if ('unread' in map) return { concurrent: { unread: map.unread }, map };
  return placed(root, line, now, map, (read) => unmergedOf(root, read));
}

/**
 * The unmerged changes that edit a package this checkout's change edits, read beside `line` at
 * the moment `now`, and the packages holding their files, by their manifests, to place them on. A remote branch is one only when its tip
 * is no older than `since` milliseconds before `now`: an older one is no concurrent work.
 */
export async function readTouching(root: string, line: MainlineRead, now: number, since: number): Promise<{ readonly concurrent: ViewConcurrent; readonly map: ViewMap }> {
  return placed(root, line, now, undefined, (read) => {
    const { scope, changes, stale, unread } = unmergedTouching(root, read.ref, read.remote, Math.floor((now - since) / 1000));
    if (scope.length === 0) return { unread: `this checkout changes nothing from ${read.spoken}, so no other change can touch it` };
    return {
      changes: changes.map(({ places, here, files }) => ({ places: places.map(touchingPlace), here, files })),
      missed: [...unread.map((place) => `${touchingPlace(place)} could not be read`), 'a pull request from a fork has no branch in this clone, and is not read'],
      touching: { scope: scope.length, days: Math.round(since / 86_400_000), stale },
    };
  });
}

/** What one reading of unmerged work said: each change with its places named, and the sentences for what it missed. */
interface Said {
  readonly changes: readonly { readonly places: readonly string[]; readonly here: boolean; readonly files: readonly string[] }[];
  readonly missed: readonly string[];
  /** Present where only the changes touching this checkout's packages were read. */
  readonly touching?: { readonly scope: number; readonly days: number; readonly stale: number };
}

/**
 * The changes `read` says, beside the mainline `line`, placed on `map` or, where none is given, on
 * the packages holding their files; or why `read` read none.
 */
async function placed(root: string, line: MainlineRead, now: number, map: DrawnMap | undefined, read: (line: Exclude<MainlineRead, { readonly unread: string }>) => Said | { readonly unread: string }): Promise<{ readonly concurrent: ViewConcurrent; readonly map: ViewMap }> {
  const empty: ViewMap = map ?? { current: true, areas: [], roles: [], packages: [] };
  if ('unread' in line) return { concurrent: { unread: line.unread }, map: empty };
  try {
    const said = read(line);
    if ('unread' in said) return { concurrent: said, map: empty };
    const spelled = spelledFrom(root, (await topLevel(root)) ?? root);
    const edited = said.changes.map(({ places, here, files }) => ({ places: here ? [...places, 'this checkout'] : places, files: files.map(spelled) }));
    const files = [...new Set(edited.flatMap((change) => change.files))];
    const drawn = map ?? manifestMap(root, files);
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
    return { concurrent: { unread: messageOf(error) }, map: empty };
  }
}

/** A place as the page names it: `worktree <path> (<branch>)`, or `branch origin/fix`. */
function touchingPlace(place: TouchingPlace): string {
  if (place.kind === 'branch') return `branch ${place.ref.replace(/^refs\/remotes\//u, '')}`;
  return `worktree ${place.path}${place.branch === undefined ? '' : ` (${place.branch})`}`;
}

/**
 * The packages holding `files`, as their manifests declare them, each at its layer among them by
 * the code map's rule. It is no picture of the source index, so nothing in it can be out of date.
 */
function manifestMap(root: string, files: readonly string[]): DrawnMap {
  const held = packagesHolding(root, files.filter((file) => !file.startsWith('../')));
  const names = new Set(held.map((one) => one.name));
  const packages = held.map((one): MapPackage => ({
    package: one.name,
    directory: one.directory,
    layer: one.layer,
    takes: one.takes.filter((name) => names.has(name)),
  }));
  return { current: true, areas: [], roles: [], packages };
}
