// compass: variance-authority.report
/**
 * The checkout as pictures: which boxes each one holds, what each box takes
 * and where it stands. Nothing here draws; `draw.ts` does.
 *
 * One rule picks the boxes: a picture of more than `MOST` packages is drawn
 * as the areas the code map gathers them into, and each area is a picture by
 * the same rule. A package is a picture of its folders. A box is placed by its
 * dependency layer, never by a simulation, so the same map is the same picture.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { address, gathered, type Table } from './rows.js';

/** The most packages one picture holds as packages. */
export const MOST = 120;

export const TYPE_ONLY = 'Type only';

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
  /** Targets reached exclusively through indexed type imports, where known. */
  readonly typeOnlyTakes?: readonly string[];
  /** The id of the innermost area that lists it, such as `4.1`. */
  readonly area?: string;
  /** Absent where the map kept no roles. */
  readonly folders?: readonly MapFolder[];
}

/** One area of the code map and the span of its packages' layers, as the map keeps them. */
export interface MapArea {
  readonly id: string;
  readonly name: string;
  readonly packages: number;
  readonly low: number;
  readonly high: number;
  readonly median: number;
}

/** The code map a page carries, or why it carries none. */
export type ViewMap =
  | { readonly unread: string }
  | {
      /** Whether the map was made from the source index as it stands. */
      readonly current: boolean;
      readonly indexDigest?: string;
      /** The starting path and the indexed files reached from it, when a path was asked for. */
      readonly scope?: {
        readonly from: string;
        readonly seeds: number;
        readonly startPackages: readonly string[];
        readonly files: number;
        readonly unresolved: number;
        readonly unowned: number;
      };
      /** Every area, largest first among its siblings. */
      readonly areas: readonly MapArea[];
      /** What a file can be for, in the order every count is in. */
      readonly roles: readonly string[];
      readonly packages: readonly MapPackage[];
    };

/** A code map that could be read, so there is one to draw. */
export type DrawnMap = Exclude<ViewMap, { readonly unread: string }>;

/** What the record holds of one directory's files. */
export interface Recorded {
  /** Rows of the Modules table. */
  readonly rows: readonly number[];
  readonly regions: number;
  readonly entered: number;
}

/** The source files a record holds: rows of its Modules table, and the position in `listedDirectories` each one is under, as the addon says: the page cannot ask it. */
export interface PlacedModules {
  readonly modules: Table;
  readonly under: readonly number[];
}

/** Every directory the map lists, each package's and its folders', with the package that lists it; the checkout's root is empty. */
export function listedDirectories(map: DrawnMap): ReadonlyMap<string, MapPackage> {
  const listed = new Map(map.packages.map((held) => [held.directory === '.' ? '' : held.directory, held]));
  for (const held of map.packages) {
    for (const { folder } of held.folders ?? []) {
      const directory = directoryOf(held, folder);
      if (!listed.has(directory)) listed.set(directory, held);
    }
  }
  return listed;
}

/** What the record holds of each package and of each listed folder, by directory. */
export function recordedBy(map: DrawnMap, { modules, under }: PlacedModules): Readonly<Record<'packages' | 'folders', ReadonlyMap<string, Recorded>>> {
  const column = (name: string) => modules.columns.find((held) => held.name === name)!;
  const [regions, missed] = [column('regions'), column('regions no test entered')];
  const listed = [...listedDirectories(map)];
  const held = { packages: new Map<string, { rows: number[]; regions: number; entered: number }>(), folders: new Map<string, { rows: number[]; regions: number; entered: number }>() };
  under.forEach((at, row) => {
    const found = listed[at];
    if (found === undefined) return;
    const all = Number(regions.at(row));
    for (const [into, directory] of [[held.packages, found[1].directory], [held.folders, found[0]]] as const) {
      const own = into.get(directory) ?? { rows: [], regions: 0, entered: 0 };
      into.set(directory, own);
      own.rows.push(row);
      own.regions += all;
      own.entered += all - Number(missed.at(row));
    }
  });
  return held;
}

/** One box of a picture. */
export interface Box {
  readonly key: string;
  readonly kind: 'area' | 'package' | 'folder';
  /** Where a click on it goes. */
  readonly address: string;
  readonly name: string;
  /** A second line, where the name does not say how much it stands for. */
  readonly note?: string;
  /** Its layer in the view; an area's is the middle one of its packages. */
  readonly layer: number;
  readonly area?: string;
  /** The boxes of the same picture it imports from, and for how many pairs of packages, one importing the other, each stands. */
  readonly takes: ReadonlyMap<string, number>;
  readonly typeOnlyTakes?: ReadonlySet<string>;
  readonly counts?: readonly number[];
  readonly recorded?: Pick<Recorded, 'regions' | 'entered'>;
  /** The packages it stands for. */
  readonly packages: readonly string[];
  /** The directories it stands for: its packages', or the folder's own. */
  readonly directories: readonly string[];
}

export interface Picture {
  readonly kind: 'areas' | 'packages' | 'folders';
  readonly label: string;
  /** Where it is by itself, which is where letting go of a box goes. */
  readonly address: string;
  readonly boxes: readonly Box[];
  /** The areas its boxes are told apart by. */
  readonly areas: readonly MapArea[];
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

type BoxFace = Pick<Box, 'kind' | 'address' | 'name' | 'note' | 'layer' | 'area'>;

function packageFace(held: MapPackage): BoxFace {
  return {
    kind: 'package', address: address('package', held.package), name: held.package, layer: held.layer,
    ...(held.area === undefined ? {} : { area: held.area }),
  };
}

function areaFace({ id, name, packages, low, high, median }: MapArea): BoxFace {
  return {
    kind: 'area', address: address('area', id), name: `${id} ${name}`, area: id,
    layer: median, note: `${packages} packages, layers ${low}–${high}`,
  };
}

function packageBoxes(
  held: readonly MapPackage[], recorded: ReadonlyMap<string, Recorded> | undefined,
  boxOf: (one: MapPackage) => string, face: (key: string, own: readonly MapPackage[]) => BoxFace,
): readonly Box[] {
  const keys = held.map(boxOf);
  const boxed = new Map(held.map((one, row) => [one.package, keys[row]!]));
  return [...gathered(held.length, (row) => keys[row]!)].map(([key, rows]): Box => {
    const own = rows.map((row) => held[row]!);
    const takes = new Map<string, number>();
    const typeOnlyTakes = new Set<string>();
    for (const one of own) {
      const typeOnly = new Set(one.typeOnlyTakes);
      for (const taken of one.takes) {
        const to = boxed.get(taken);
        if (to === undefined || to === key) continue;
        const pairs = takes.get(to) ?? 0;
        takes.set(to, pairs + 1);
        if (typeOnly.has(taken) && (pairs === 0 || typeOnlyTakes.has(to))) typeOnlyTakes.add(to);
        else typeOnlyTakes.delete(to);
      }
    }
    const counts = summed(own.map(countsOf).filter((one) => one !== undefined));
    const known = own.flatMap((one) => recorded?.get(one.directory) ?? []);
    return {
      key,
      ...face(key, own),
      takes,
      ...(typeOnlyTakes.size === 0 ? {} : { typeOnlyTakes }),
      ...(counts === undefined ? {} : { counts }),
      ...(known.length === 0 ? {} : { recorded: { regions: known.reduce((sum, one) => sum + one.regions, 0), entered: known.reduce((sum, one) => sum + one.entered, 0) } }),
      packages: own.map((one) => one.package),
      directories: own.map((one) => directoryOf(one, '')),
    };
  });
}

/** The picture of area `id`, or of the checkout for `''`. */
export function pictureOf(map: DrawnMap, recorded: ReadonlyMap<string, Recorded> | undefined, id = ''): Picture {
  const held = packagesIn(map, id);
  const areas = map.areas.filter((area) => childOf(id, area.id) === area.id);
  const asAreas = held.length > MOST && areas.length > 0;
  const boxOf = (one: MapPackage): string => asAreas ? (childOf(id, one.area) ?? one.package) : one.package;
  const boxes = packageBoxes(held, recorded, boxOf, (key, own) => {
    const area = asAreas ? areas.find((one) => one.id === key) : undefined;
    return area === undefined
      ? { ...packageFace(own[0]!), ...(asAreas ? { note: 'a package in no area' } : {}) }
      : areaFace(area);
  });
  return {
    areas, address: id === '' ? 'map' : address('area', id), boxes,
    kind: asAreas ? 'areas' : 'packages',
    label: asAreas ? 'areas by the middle layer of their packages' : 'packages by dependency layer',
  };
}

/** A package and its direct relationships, with the selected package and highest dependency pinned. */
export function pictureAround(
  map: DrawnMap, recorded: ReadonlyMap<string, Recorded> | undefined, parent: string,
  held: readonly MapPackage[], pinned: ReadonlySet<string>,
): Picture {
  const packageNames = new Set(held.map((one) => one.package));
  const relatedAreas = new Set(held.map((one) => childOf('', one.area)));
  const areas = map.areas.filter((area) => relatedAreas.has(area.id));
  const keys = new Map<string, string>();
  const byKey = new Map<string, MapArea>();
  if (held.length > MOST) {
    for (const area of areas) {
      let key = address('area', area.id);
      while (packageNames.has(key)) key = `/${key}`;
      keys.set(area.id, key);
      byKey.set(key, area);
    }
  }
  const boxOf = (one: MapPackage): string => pinned.has(one.package)
    ? one.package : (keys.get(childOf('', one.area) ?? '') ?? one.package);
  const boxes = packageBoxes(held, recorded, boxOf, (key, own) => {
    const area = byKey.get(key);
    if (area === undefined) return packageFace(own[0]!);
    const layers = own.map(({ layer }) => layer).sort((a, b) => a - b);
    return areaFace({ ...area, packages: layers.length, low: layers[0]!, high: layers.at(-1)!, median: layers[Math.floor((layers.length - 1) / 2)]! });
  });
  return {
    areas, boxes, address: parent === '' ? 'map' : address('area', parent),
    kind: 'packages', label: 'direct dependencies and consumers by layer',
  };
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
      const directory = directoryOf(held, one.folder);
      const known = recorded?.get(directory);
      return {
        key: key(at),
        kind: 'folder',
        address: address('folder', key(at)),
        name: one.folder === '' ? './' : `${one.folder}/`,
        note: `${files} ${files === 1 ? 'file' : 'files'}${one.unlisted === 0 ? '' : `, ${one.unlisted} ${one.unlisted === 1 ? 'folder' : 'folders'} in it`}`,
        layer: one.layer,
        takes: new Map(one.takes.map((to) => [key(to), 1])),
        counts: one.counts,
        ...(known === undefined ? {} : { recorded: known }),
        packages: [],
        directories: [directory],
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
