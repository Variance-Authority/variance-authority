// compass: variance-authority.reach.crossings
/**
 * The checkout as pictures: which boxes each one holds, what each box takes
 * and where it stands. Nothing here draws; `view-map-draw.ts` does.
 *
 * One rule picks the boxes: a picture of more than `MOST` packages is drawn
 * as the areas the code map gathers them into, and each area is a picture by
 * the same rule. A package is a picture of its folders. A box is placed by its
 * dependency layer, never by a simulation, so the same map is the same picture.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { address, gathered, type Table } from './view-rows.js';

/** The most packages one picture holds as packages. */
export const MOST = 120;

/** One folder of a package: the files whose nearest listed folder it is. */
export interface MapFolder {
  /** Its path below the package's directory; empty for the package's own. */
  readonly folder: string;
  readonly layer: number;
  /** The folders of the same package it imports from, by position. */
  readonly takes: readonly number[];
  /** How many of its files are for each thing, as `DrawnMap.roles` names them. */
  readonly counts: readonly number[];
  /** The folders directly below it that are not listed. */
  readonly unlisted: number;
}

/** One package of the code map, as the page carries it. */
export interface MapPackage {
  readonly package: string;
  readonly directory: string;
  readonly layer: number;
  /** The packages it imports from. */
  readonly takes: readonly string[];
  /** The id of the innermost area that lists it, such as `4.1`. */
  readonly area?: string;
  /** Absent where the map kept no roles. */
  readonly folders?: readonly MapFolder[];
}

/** The code map a page carries, or why it carries none. */
export type ViewMap =
  | { readonly unread: string }
  | {
      /** Whether the map was made from the source index as it stands. */
      readonly current: boolean;
      /** The areas directly inside every picture drawn, largest first in each. */
      readonly areas: readonly { readonly id: string; readonly name: string }[];
      /** What a file can be for, in the order every count is in. */
      readonly roles: readonly string[];
      readonly packages: readonly MapPackage[];
    };

export type DrawnMap = Exclude<ViewMap, { readonly unread: string }>;

/** What the record holds of one directory's files. */
export interface Recorded {
  /** Rows of the Modules table. */
  readonly rows: readonly number[];
  readonly regions: number;
  readonly entered: number;
}

/** `modules`' rows, all or those in `among`, gathered by the directory of `directories` nearest above each file. */
export function recordedBy(directories: readonly string[], modules: Table, among?: readonly number[]): ReadonlyMap<string, Recorded> {
  const owners = new Map(directories.map((directory) => [directory === '.' ? '' : directory, directory]));
  const above = new Map<string, string | undefined>();
  const ownerOf = (directory: string): string | undefined => {
    if (above.has(directory)) return above.get(directory);
    const found = owners.get(directory) ?? (directory === '' ? undefined : ownerOf(parentOf(directory)));
    above.set(directory, found);
    return found;
  };
  const column = (name: string) => modules.columns.find((held) => held.name === name)!;
  const [file, regions, missed] = [column('module'), column('regions'), column('regions no test entered')];
  const held = new Map<string, { rows: number[]; regions: number; entered: number }>();
  const add = (row: number): void => {
    const owner = ownerOf(parentOf(String(file.at(row))));
    if (owner === undefined) return;
    let into = held.get(owner);
    if (into === undefined) held.set(owner, (into = { rows: [], regions: 0, entered: 0 }));
    const all = Number(regions.at(row));
    into.rows.push(row);
    into.regions += all;
    into.entered += all - Number(missed.at(row));
  };
  if (among === undefined) for (let row = 0; row < modules.count; row += 1) add(row);
  else among.forEach(add);
  return held;
}

const parentOf = (path: string): string => path.slice(0, Math.max(path.lastIndexOf('/'), 0));

/** One box of a picture. */
export interface Box {
  readonly key: string;
  readonly kind: 'area' | 'package' | 'folder';
  /** Where a click on it goes. */
  readonly address: string;
  readonly name: string;
  /** A second line, where the name does not say how much it stands for. */
  readonly note?: string;
  /** Its layer in the checkout; an area's is the middle one of its packages. */
  readonly layer: number;
  /** The row of a picture of packages or folders it stands in, counted from the lowest. */
  readonly rank: number;
  readonly area?: string;
  /** The boxes of the same picture it imports from, and how many imports between packages each stands for. */
  readonly takes: ReadonlyMap<string, number>;
  readonly counts?: readonly number[];
  readonly recorded?: Pick<Recorded, 'regions' | 'entered'>;
  /** The packages it stands for. */
  readonly packages: readonly string[];
}

export interface Picture {
  readonly kind: 'areas' | 'packages' | 'folders';
  readonly label: string;
  /** Where it is by itself, which is where letting go of a box goes. */
  readonly address: string;
  readonly boxes: readonly Box[];
  /** The areas its boxes are told apart by. */
  readonly areas: readonly { readonly id: string; readonly name: string }[];
}

const summed = (lists: readonly (readonly number[])[]): number[] | undefined => (lists.length === 0 ? undefined : lists[0]!.map((_, at) => lists.reduce((sum, held) => sum + held[at]!, 0)));
/** The files of one package by what they are for. */
export const countsOf = ({ folders }: MapPackage): number[] | undefined => (folders === undefined ? undefined : summed(folders.map(({ counts }) => counts)));
const within = (area: string | undefined, id: string): boolean => id === '' || area === id || (area?.startsWith(`${id}.`) ?? false);
/** The area directly inside `id` that holds `area`; undefined where none does. */
const childOf = (id: string, area: string | undefined): string | undefined => {
  if (area === undefined || area === id || !within(area, id)) return undefined;
  return area.split('.').slice(0, id === '' ? 1 : id.split('.').length + 1).join('.');
};

/** The packages in area `id`, every package for `''`. */
export const packagesIn = (map: DrawnMap, id: string): readonly MapPackage[] => map.packages.filter(({ area }) => within(area, id));

/** The picture of area `id`, or of the checkout for `''`. */
export function pictureOf(map: DrawnMap, recorded: ReadonlyMap<string, Recorded> | undefined, id = ''): Picture {
  const held = packagesIn(map, id);
  const areas = map.areas.filter((area) => childOf(id, area.id) === area.id);
  const picture = { areas, address: id === '' ? 'map' : address('area', id) };
  const asAreas = held.length > MOST && areas.length > 0;
  const boxOf = (one: MapPackage): string => (asAreas ? (childOf(id, one.area) ?? one.package) : one.package);
  const boxed = new Map(held.map((one) => [one.package, boxOf(one)]));
  const ranks = asAreas ? undefined : ranked(held);
  const boxes = [...gathered(held.length, (row) => boxOf(held[row]!))].map(([key, rows]): Box => {
    const own = rows.map((row) => held[row]!);
    const area = areas.find((one) => one.id === key);
    const takes = new Map<string, number>();
    for (const taken of own.flatMap((one) => one.takes)) {
      const to = boxed.get(taken);
      if (to !== undefined && to !== key) takes.set(to, (takes.get(to) ?? 0) + 1);
    }
    const layers = own.map(({ layer }) => layer).sort((a, b) => a - b);
    const layer = layers[(layers.length - 1) >> 1]!;
    const counts = summed(own.map(countsOf).filter((one) => one !== undefined));
    const known = own.flatMap((one) => recorded?.get(one.directory) ?? []);
    const stands = own[0]!;
    return {
      key,
      ...(area === undefined
        ? { kind: 'package' as const, address: address('package', stands.package), name: stands.package, ...(asAreas ? { note: 'a package in no area' } : {}) }
        : { kind: 'area' as const, address: address('area', area.id), name: `${area.id} ${area.name}`, note: `${own.length} packages, layers ${layers[0]}–${layers.at(-1)}` }),
      layer,
      rank: ranks?.get(key) ?? layer,
      ...(area === undefined && stands.area === undefined ? {} : { area: area?.id ?? stands.area! }),
      takes,
      ...(counts === undefined ? {} : { counts }),
      ...(known.length === 0 ? {} : { recorded: { regions: known.reduce((sum, one) => sum + one.regions, 0), entered: known.reduce((sum, one) => sum + one.entered, 0) } }),
      packages: own.map((one) => one.package),
    };
  });
  return { ...picture, kind: asAreas ? 'areas' : 'packages', label: asAreas ? 'areas by the middle layer of their packages' : 'packages by dependency layer', boxes };
}

/**
 * Each package's row among `held` alone: one above the highest it takes there,
 * with packages that take each other on one. For a whole checkout that is its
 * layer; in one area it closes the rows no package of the area is in.
 */
function ranked(held: readonly MapPackage[]): ReadonlyMap<string, number> {
  const named = new Map(held.map((one) => [one.package, one]));
  const ranks = new Map<string, number>();
  const layers = gathered(held.length, (row) => String(held[row]!.layer));
  for (const layer of [...layers.keys()].map(Number).sort((a, b) => a - b)) {
    const row = layers.get(String(layer))!.map((at) => held[at]!);
    for (const one of row) ranks.set(one.package, one.takes.reduce((most, taken) => ((named.get(taken)?.layer ?? layer) < layer ? Math.max(most, ranks.get(taken)! + 1) : most), 1));
    // Two packages on one layer import each other only in a circle, which stands on one row.
    for (let moved = true; moved; ) {
      moved = false;
      for (const one of row) {
        for (const taken of one.takes) {
          if (named.get(taken)?.layer !== layer || ranks.get(taken) === ranks.get(one.package)) continue;
          const most = Math.max(ranks.get(taken)!, ranks.get(one.package)!);
          ranks.set(taken, most).set(one.package, most);
          moved = true;
        }
      }
    }
  }
  return ranks;
}

/** What names a folder of a package in an address. */
export const folderKey = (held: MapPackage, folder: string): string => `${held.package}#${folder}`;
/** A folder's directory, as the record spells the paths under it. */
export const directoryOf = (held: MapPackage, folder: string): string => [held.directory === '.' ? '' : held.directory, folder].filter((part) => part !== '').join('/');

/** The picture of one package's folders; undefined where it has fewer than two. */
export function foldersOf(held: MapPackage, recorded: ReadonlyMap<string, Recorded> | undefined): Picture | undefined {
  const { folders = [] } = held;
  if (folders.length < 2) return undefined;
  const key = (at: number): string => folderKey(held, folders[at]!.folder);
  return {
    kind: 'folders',
    label: `folders of ${held.package} by the folders they take`,
    address: address('package', held.package),
    areas: [],
    boxes: folders.map((one, at): Box => {
      const files = one.counts.reduce((sum, count) => sum + count, 0);
      const known = recorded?.get(directoryOf(held, one.folder));
      return {
        key: key(at),
        kind: 'folder',
        address: address('folder', key(at)),
        name: one.folder === '' ? './' : `${one.folder}/`,
        note: `${files} ${files === 1 ? 'file' : 'files'}${one.unlisted === 0 ? '' : `, ${one.unlisted} ${one.unlisted === 1 ? 'folder' : 'folders'} in it`}`,
        layer: one.layer,
        rank: one.layer,
        takes: new Map(one.takes.map((to) => [key(to), 1])),
        counts: one.counts,
        ...(known === undefined ? {} : { recorded: known }),
        packages: [],
      };
    }),
  };
}

/** The areas from the checkout down to the picture that draws `held` as a package. */
export function trailOf(map: DrawnMap, held: MapPackage): readonly string[] {
  const trail = [''];
  while (packagesIn(map, trail.at(-1)!).length > MOST) {
    const next = childOf(trail.at(-1)!, held.area);
    if (next === undefined || !map.areas.some(({ id }) => id === next)) break;
    trail.push(next);
  }
  return trail;
}

/** The scope most packages share, with its slash, or nothing: a box leaves it out of its name. */
export function sharedScope(names: readonly string[]): string {
  const scopes = names.filter((name) => name.startsWith('@')).map((name) => name.slice(0, name.indexOf('/') + 1));
  return [...gathered(scopes.length, (row) => scopes[row]!)].sort((a, b) => b[1].length - a[1].length || codeUnitOrder(a[0], b[0]))[0]?.[0] ?? '';
}
