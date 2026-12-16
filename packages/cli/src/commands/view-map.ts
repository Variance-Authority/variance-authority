// compass: variance-authority.reach.crossings
/**
 * The checkout's packages as a picture: where each one is placed, and what
 * each colouring says of it. Nothing here draws; `view-map-draw.ts` does.
 *
 * A package is placed by its dependency layer, never by a simulation, so the
 * same map is the same picture. A line runs down from a package to one it takes;
 * only packages that take each other share a layer, and theirs run beneath it.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { Table } from './view-rows.js';

/** One package of the code map, as the page carries it. */
export interface MapPackage {
  readonly package: string;
  readonly directory: string;
  readonly layer: number;
  /** The packages it imports from. */
  readonly takes: readonly string[];
  /** The id of the innermost area that lists it, such as `4.1`. */
  readonly area?: string;
  /** How many of its files are for each thing; absent where the map kept no roles. */
  readonly roles?: readonly { readonly role: string; readonly files: number }[];
}

/** The code map a page carries, or why it carries none. */
export type ViewMap =
  | { readonly unread: string }
  | {
      /** Whether the map was made from the source index as it stands. */
      readonly current: boolean;
      /** The areas of the map's top page, largest first. */
      readonly areas: readonly { readonly id: string; readonly name: string }[];
      readonly packages: readonly MapPackage[];
    };

export type DrawnMap = Exclude<ViewMap, { readonly unread: string }>;

/** What the record holds of one package. */
export interface Recorded {
  /** Rows of the Modules table. */
  readonly rows: readonly number[];
  readonly regions: number;
  readonly entered: number;
}

/** The record's source files gathered by the package whose directory is nearest above each. */
export function recordedBy(packages: readonly MapPackage[], modules: Table): ReadonlyMap<string, Recorded> {
  const owners = new Map(packages.map((held) => [held.directory === '.' ? '' : held.directory, held.package]));
  const above = new Map<string, string | undefined>();
  const ownerOf = (directory: string): string | undefined => {
    if (above.has(directory)) return above.get(directory);
    const found = owners.get(directory) ?? (directory === '' ? undefined : ownerOf(directory.slice(0, Math.max(directory.lastIndexOf('/'), 0))));
    above.set(directory, found);
    return found;
  };
  const column = (name: string) => modules.columns.find((held) => held.name === name)!;
  const [file, regions, missed] = [column('module'), column('regions'), column('regions no test entered')];
  const held = new Map<string, { rows: number[]; regions: number; entered: number }>();
  for (let row = 0; row < modules.count; row += 1) {
    const path = String(file.at(row));
    const owner = ownerOf(path.slice(0, Math.max(path.lastIndexOf('/'), 0)));
    if (owner === undefined) continue;
    let into = held.get(owner);
    if (into === undefined) held.set(owner, (into = { rows: [], regions: 0, entered: 0 }));
    const all = Number(regions.at(row));
    into.rows.push(row);
    into.regions += all;
    into.entered += all - Number(missed.at(row));
  }
  return held;
}

export const NODE = { width: 166, height: 32 } as const;
const GAP = 10;
const COLUMNS = 8;
const GUTTER = 70;
const LINE = NODE.height + GAP;
const BETWEEN = 34;
const WIDTH = GUTTER + COLUMNS * (NODE.width + GAP);

export interface Placed {
  readonly width: number;
  readonly height: number;
  readonly layers: readonly { readonly layer: number; readonly top: number; readonly height: number }[];
  readonly at: ReadonlyMap<string, { readonly x: number; readonly y: number }>;
}

const areaOrder = (a: string | undefined, b: string | undefined): number => {
  const [left, right] = [a, b].map((id) => (id === undefined ? [Infinity] : id.split('.').map(Number)));
  for (let at = 0; at < Math.max(left!.length, right!.length); at += 1) {
    const [x, y] = [left![at] ?? 0, right![at] ?? 0];
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
};

/** Every package's place: the highest layer first, a layer wrapped into as many lines as it needs, its areas side by side. */
export function placed(packages: readonly MapPackage[]): Placed {
  const byLayer = new Map<number, MapPackage[]>();
  for (const held of packages) byLayer.set(held.layer, [...(byLayer.get(held.layer) ?? []), held]);
  const at = new Map<string, { x: number; y: number }>();
  const layers: { layer: number; top: number; height: number }[] = [];
  let top = 0;
  for (const layer of [...byLayer.keys()].sort((a, b) => b - a)) {
    const row = byLayer.get(layer)!.sort((a, b) => areaOrder(a.area, b.area) || codeUnitOrder(a.package, b.package));
    row.forEach((held, index) => at.set(held.package, { x: GUTTER + (index % COLUMNS) * (NODE.width + GAP), y: top + Math.floor(index / COLUMNS) * LINE }));
    const height = Math.ceil(row.length / COLUMNS) * LINE - GAP;
    layers.push({ layer, top, height });
    top += height + BETWEEN;
  }
  return { width: WIDTH, height: Math.max(top - BETWEEN, 0), layers, at };
}

/** A bucket of a colouring; one without a colour is drawn hollow. */
export interface Bucket {
  readonly name: string;
  readonly colour?: string;
}

/** One way to colour the packages. */
export interface Colouring {
  readonly id: string;
  /** What the control calls it. */
  readonly label: string;
  readonly hint: string;
  /** Why it cannot be chosen. */
  readonly absent?: string;
  readonly buckets: readonly Bucket[];
  /** The buckets a package is in, by position, with the share of it each holds. */
  of(held: MapPackage): readonly { readonly bucket: number; readonly share: number }[];
}

const REST = '#8f8580';
/** Told apart in this order under the common colour deficiencies; orange is left for what is selected. */
const AREAS = ['#338ced', '#00a888', '#d28e05', '#e24d8b', '#9887ef'] as const;
const LAYERS = ['#7a5f24', '#9a7830', '#b7923a', '#d3b160', '#ecd08c'] as const;
const ENTERED = ['#3f5f48', '#5f8a6d', '#8db59b', '#c4dfcd'] as const;
const ROLES: Readonly<Record<string, string>> = { production: '#338ced', test: '#d28e05', support: REST, 'loose end': '#e24d8b' };
const whole = (bucket: number) => [{ bucket, share: 1 }] as const;

function byArea({ areas }: DrawnMap): Colouring {
  const named = areas.slice(0, AREAS.length);
  const smaller = areas.length > named.length;
  const buckets: Bucket[] = [...named.map(({ id, name }, at) => ({ name: `${id} ${name}`, colour: AREAS[at]! })), ...(smaller ? [{ name: 'a smaller area', colour: REST }] : []), { name: 'no area' }];
  return {
    id: 'area',
    label: 'area',
    hint: 'packages that import each other, gathered by the code map; the number on a package is its area',
    buckets,
    of: ({ area }) => {
      if (area === undefined) return whole(buckets.length - 1);
      const at = named.findIndex(({ id }) => id === area.split('.')[0]);
      return whole(at === -1 ? named.length : at);
    },
  };
}

function byLayer({ packages }: DrawnMap): Colouring {
  const highest = packages.reduce((most, { layer }) => Math.max(most, layer), 1);
  const steps = Math.min(highest, LAYERS.length);
  const step = (layer: number) => Math.floor(((layer - 1) * steps) / highest);
  const range = (at: number): string => {
    const held = Array.from({ length: highest }, (_, index) => index + 1).filter((layer) => step(layer) === at);
    return held.length === 1 ? `layer ${held[0]}` : `layers ${held[0]}–${held.at(-1)}`;
  };
  // The highest layer is drawn first, so the legend names it first.
  const buckets = Array.from({ length: steps }, (_, index) => steps - 1 - index).map((at) => ({ name: range(at), colour: LAYERS[steps === 1 ? 2 : Math.round((at * (LAYERS.length - 1)) / (steps - 1))]! }));
  return { id: 'layer', label: 'layer', hint: 'layer 1 takes no package, and every other is one above the highest it takes; packages that import each other share a layer', buckets, of: ({ layer }) => whole(steps - 1 - step(layer)) };
}

function byRole({ packages }: DrawnMap): Colouring {
  const names = Object.keys(ROLES);
  const kept = packages.some(({ roles }) => roles !== undefined);
  return {
    id: 'role',
    label: 'role of files',
    hint: 'what a package’s files are for; one that holds several is counted in each',
    ...(kept ? {} : { absent: 'the code map keeps no roles where git does not list the checkout' }),
    buckets: [...names.map((name) => ({ name, colour: ROLES[name]! })), { name: 'no counted file' }],
    of: ({ roles = [] }) => {
      const files = roles.reduce((sum, held) => sum + held.files, 0);
      return files === 0 ? whole(names.length) : roles.filter((held) => held.files > 0).map((held) => ({ bucket: names.indexOf(held.role), share: held.files / files }));
    },
  };
}

function byEntered(recorded: ReadonlyMap<string, Recorded> | undefined): Colouring {
  const buckets = [
    { name: 'over 75%', colour: ENTERED[3] },
    { name: '51–75%', colour: ENTERED[2] },
    { name: '26–50%', colour: ENTERED[1] },
    { name: 'up to 25%', colour: ENTERED[0] },
    { name: 'no test entered', colour: REST },
    { name: 'nothing recorded' },
  ];
  return {
    id: 'entered',
    label: 'what tests entered',
    hint: 'the share of a package’s recorded functions, branches and module bodies that a test entered; entered is not checked',
    ...(recorded === undefined ? { absent: 'nothing is recorded' } : {}),
    buckets,
    of: (held) => {
      const { regions = 0, entered = 0 } = recorded?.get(held.package) ?? {};
      if (regions === 0) return whole(5);
      return whole(entered === 0 ? 4 : 4 - Math.ceil((entered / regions) * 4));
    },
  };
}

/** Every colouring of `map`, in the order the control lists them. */
export function colourings(map: DrawnMap, recorded: ReadonlyMap<string, Recorded> | undefined): readonly Colouring[] {
  return [byArea(map), byLayer(map), byRole(map), byEntered(recorded)];
}

/** The scope most packages share, with its slash, or nothing: a node leaves it out of its name. */
export function sharedScope(packages: readonly MapPackage[]): string {
  const counts = new Map<string, number>();
  for (const { package: name } of packages) {
    const scope = name.startsWith('@') ? name.slice(0, name.indexOf('/') + 1) : '';
    if (scope !== '') counts.set(scope, (counts.get(scope) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || codeUnitOrder(a[0], b[0]))[0]?.[0] ?? '';
}
