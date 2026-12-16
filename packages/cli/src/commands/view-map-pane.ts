// compass: variance-authority.reach.crossings
/** The Map tab, and what an area, a package and a folder open: a picture, and the tables about it. */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { html, mapOf, trail, type Chosen } from './view-map-draw.js';
import { countsOf, directoryOf, folderKey, foldersOf, packagesIn, pictureOf, recordedBy, trailOf, type Box, type DrawnMap, type MapPackage, type Picture, type Recorded, type ViewMap } from './view-map.js';
import type { Tab } from './view-panes.js';
import { address, listed, once, rowsOf, type Cell, type Detail, type Table } from './view-rows.js';

export interface MapPane {
  readonly tab: Tab;
  /** What `area/<id>`, `package/<name>` or `folder/<package>#<path>` opens. */
  detail(kind: string, key: string): Detail | undefined;
}

type Row = readonly [address: string, ...cells: Cell[]];

/** A table whose first cell opens the address each row starts with. */
function linked(id: string, label: string, hint: string, names: readonly string[], rows: readonly Row[]): Table {
  const table = listed({ id, label, hint }, names, rows.map(([, ...cells]) => cells));
  return { ...table, columns: table.columns.map((column, at) => (at === 0 ? { ...column, link: (row: number) => rows[row]![0] } : column)) };
}

const packageRows = (held: readonly MapPackage[]): Row[] => held.map((one) => [address('package', one.package), one.package, one.layer, one.area, one.directory]);
const PACKAGE = ['package', 'layer', 'area', 'directory'] as const;

/** The boxes `key` takes and those that take it; areas joined by most pairs of packages first. */
function around({ boxes }: Picture, key: string, what: string): readonly Table[] {
  const rows = (joined: readonly (readonly [Box, number])[]): Row[] => [...joined].sort((a, b) => b[1] - a[1] || codeUnitOrder(a[0].key, b[0].key)).map(([box, count]) => (what === 'area' ? [box.address, box.name, count] : [box.address, box.name, box.layer, box.note]));
  const names = what === 'area' ? [what, 'package pairs'] : [what, 'layer', 'holds'];
  const pairs = what === 'area' ? ', by how many pairs of packages, one importing the other' : '';
  const own = boxes.find((box) => box.key === key)!;
  return [
    linked('takes', 'Takes', `every ${what} here it imports from${pairs}`, names, rows(boxes.flatMap((box) => (own.takes.has(box.key) ? [[box, own.takes.get(box.key)!] as const] : [])))),
    linked('taken-by', 'Taken by', `every ${what} here that imports from it${pairs}`, names, rows(boxes.flatMap((box) => (box.takes.has(key) ? [[box, box.takes.get(key)!] as const] : [])))),
  ];
}

/** The pane of `map`, coloured by `modules`, the record's source files, where there are any; `testsOf` draws a package's own cases. */
export function mapPane(map: ViewMap, modules: Table | undefined, testsOf?: (name: string) => HTMLElement): MapPane {
  const tab = (facts: Tab['facts'], element?: () => HTMLElement): Tab => ({ id: 'map', label: 'Map', tables: () => [], facts, ...(element === undefined ? {} : { element }) });
  if ('unread' in map) return { tab: tab(() => [['map', map.unread]]), detail: () => undefined };
  return drawnPane(map, modules, tab, testsOf);
}

function drawnPane(map: DrawnMap, modules: Table | undefined, tab: (facts: Tab['facts'], element: () => HTMLElement) => Tab, testsOf: ((name: string) => HTMLElement) | undefined): MapPane {
  const recorded = once(() => (modules === undefined ? undefined : recordedBy(map.packages.map(({ directory }) => directory), modules)));
  const named = new Map(map.packages.map((held) => [held.package, held]));
  const chosen: Chosen = { colour: 'area' };
  const notes: ReturnType<Tab['facts']> = [
    ...(map.current ? [] : [['out of date', 'the source index moved after this map was made; `variance index` makes it again'] as const]),
    ...(modules === undefined ? [['tests', 'Nothing is recorded with regions, so the map cannot show what the tests entered; a recorded run adds that, and the tabs of the record.'] as const] : []),
  ];
  const drawn = (picture: Picture, selected?: string): HTMLElement => mapOf(picture, map, modules !== undefined, chosen, selected);
  const areaName = (id: string): string => (id === '' ? 'Map' : `${id} ${map.areas.find((area) => area.id === id)?.name ?? ''}`.trim());
  const steps = (areas: readonly string[]) => areas.map((id) => [areaName(id), id === '' ? 'map' : address('area', id)] as const);
  const roleFacts = (counts: readonly number[] = []) => counts.flatMap((files, at) => (files === 0 ? [] : [[`${map.roles[at]} files`, files] as const]));
  const reach = (own: Recorded | undefined) => [['regions recorded', own?.regions], ['regions a test entered', own?.entered]] as const;
  const files = (own: Recorded | undefined, what: string): Table[] => (modules === undefined ? [] : [rowsOf(modules, own?.rows ?? [], { id: `of-${what}`, label: 'Recorded files', hint: `each of its source files the record holds` })]);
  /** What the record holds of each folder of `held`. */
  const recordedIn = (held: MapPackage) => {
    const rows = recorded()?.get(held.directory)?.rows;
    return rows === undefined ? undefined : recordedBy((held.folders ?? []).map(({ folder }) => directoryOf(held, folder)), modules!, rows);
  };
  const box = (...parts: readonly (HTMLElement | undefined)[]): HTMLElement => {
    const made = document.createElement('div');
    made.append(...parts.filter((part) => part !== undefined));
    return made;
  };

  const area = (id: string): Detail | undefined => {
    if (!map.areas.some((one) => one.id === id)) return undefined;
    const parents = id.split('.').slice(0, -1).map((_, at, all) => all.slice(0, at + 1).join('.'));
    const held = packagesIn(map, id);
    const outer = pictureOf(map, recorded(), parents.at(-1) ?? '');
    return {
      title: areaName(id),
      element: () => box(trail(steps(['', ...parents])), drawn(pictureOf(map, recorded(), id))),
      facts: [['packages', held.length]],
      tables: [...(outer.kind === 'areas' ? around(outer, id, 'area') : []), linked('packages', 'Packages', 'every package in it', PACKAGE, packageRows(held))],
    };
  };

  const ofPackage = (name: string): Detail | undefined => {
    const held = named.get(name);
    if (held === undefined) return undefined;
    const above = trailOf(map, held);
    const own = recorded()?.get(held.directory);
    const takers = map.packages.filter((one) => one.takes.includes(name)).sort((a, b) => codeUnitOrder(a.package, b.package));
    return {
      title: name,
      element: () => {
        const folders = foldersOf(held, recordedIn(held));
        const way = trail(steps(above));
        const around = drawn(pictureOf(map, recorded(), above.at(-1)), name);
        // The picture around a package can be many screens tall, and these are under it.
        const under = (title: string, jump: string, picture: HTMLElement): readonly HTMLElement[] => {
          const heading = html('h2', '', title);
          const down = html('button', 'down', `${jump} ↓`) as HTMLButtonElement;
          down.type = 'button';
          down.addEventListener('click', () => heading.scrollIntoView());
          way.append(down);
          return [heading, picture];
        };
        return box(
          way,
          around,
          ...(testsOf === undefined ? [] : under('Its tests', 'its tests', testsOf(name))),
          ...(folders === undefined ? [] : under('Its folders', `its ${folders.boxes.length} folders`, drawn(folders))),
        );
      },
      facts: [['directory', held.directory === '' ? '.' : held.directory], ['layer', held.layer], ['area', held.area], ...roleFacts(countsOf(held)), ...reach(own)],
      tables: [
        linked('takes', 'Takes', 'every package it imports from', PACKAGE, packageRows(held.takes.flatMap((taken) => named.get(taken) ?? []))),
        linked('taken-by', 'Taken by', 'every package that imports from it', PACKAGE, packageRows(takers)),
        ...files(own, 'package'),
      ],
    };
  };

  const ofFolder = (key: string): Detail | undefined => {
    const [name = '', folder = ''] = key.split(/#(.*)/su);
    const held = named.get(name);
    const one = held?.folders?.find((listedOne) => listedOne.folder === folder);
    const within = held === undefined ? undefined : recordedIn(held);
    const picture = held === undefined ? undefined : foldersOf(held, within);
    if (held === undefined || one === undefined || picture === undefined) return undefined;
    const own = within?.get(directoryOf(held, folder));
    return {
      title: directoryOf(held, folder) || '.',
      element: () => box(trail([...steps(trailOf(map, held)), [name, address('package', name)]]), drawn(picture, folderKey(held, folder))),
      facts: [['package', name], ['layer', one.layer], ['folders in it, not drawn', one.unlisted || undefined], ...roleFacts(one.counts), ...reach(own)],
      tables: [...around(picture, key, 'folder'), ...files(own, 'folder')],
    };
  };

  return {
    // One package is one box, so a repository of one opens on what it is made of.
    tab: tab(() => notes, () => drawn((map.packages.length === 1 ? foldersOf(map.packages[0]!, recordedIn(map.packages[0]!)) : undefined) ?? pictureOf(map, recorded()))),
    detail: (kind, key) => (kind === 'area' ? area(key) : kind === 'package' ? ofPackage(key) : ofFolder(key)),
  };
}
