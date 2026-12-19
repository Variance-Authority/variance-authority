// compass: variance-authority.report
/** The Map tab, and what an area, a package and a folder open: a picture, and the tables about it. */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { changeSaid, standingOn, type ViewChange } from './change.js';
import { concurrentCounts, concurrentIn, concurrentSaid, type ViewConcurrent } from './concurrent.js';
import type { ViewGrades } from './colour.js';
import { html, mapOf, trail, type Chosen } from './draw.js';
import { countsOf, directoryOf, folderKey, foldersOf, packagesIn, pictureAround, pictureOf, recordedBy, trailOf, TYPE_ONLY, type DrawnMap, type MapPackage, type Picture, type PlacedModules, type Recorded, type ViewMap } from './code-map.js';
import { landedSaid, type ViewLanded } from './landed.js';
import { gapsOf, percentOf, type ViewOwn } from './own.js';
import type { Tab } from './show.js';
import { address, listed, once, rowsOf, type Cell, type Detail, type Table } from './rows.js';

export interface MapPane {
  readonly tab: Tab;
  /** What `area/<id>`, `package/<name>` or `folder/<package>#<path>` opens. */
  detail(kind: string, key: string): Detail | undefined;
}

type Row = readonly [address: string, ...cells: Cell[]];

/** A table whose first cell opens the address each row starts with. */
function linked(id: string, label: string, hint: string, names: readonly string[], rows: readonly Row[], typeOnly?: readonly boolean[]): Table {
  const marked = typeOnly?.includes(true);
  const table = listed({ id, label, hint }, marked ? [...names, 'import'] : names,
    rows.map(([, ...cells], at) => (marked ? [...cells, typeOnly?.[at] ? TYPE_ONLY : undefined] : cells)));
  return { ...table, columns: table.columns.map((column, at) => (at === 0 ? { ...column, link: (row: number) => rows[row]![0] } : column)) };
}

const packageRows = (held: readonly MapPackage[]): Row[] => held.map((one) => [address('package', one.package), one.package, one.layer, one.area, one.directory]);
const PACKAGE = ['package', 'layer', 'area', 'directory'] as const;
const highestFirst = (a: MapPackage, b: MapPackage): number => b.layer - a.layer || codeUnitOrder(a.package, b.package);

/** The boxes `key` takes and those that take it; areas joined by most pairs of packages first. */
function around({ boxes }: Picture, key: string, what: string): readonly Table[] {
  const names = what === 'area' ? [what, 'package pairs'] : [what, 'layer', 'holds'];
  const pairs = what === 'area' ? ', by how many pairs of packages, one importing the other' : '';
  const own = boxes.find((box) => box.key === key)!;
  const joined = (id: string, label: string, hint: string, incoming: boolean): Table => {
    const crossings = boxes.flatMap((box) => {
      const [from, to] = incoming ? [box, key] : [own, box.key];
      const count = from.takes.get(to);
      return count === undefined ? [] : [{ box, count, typeOnly: from.typeOnlyTakes?.has(to) === true }];
    }).sort((a, b) => b.count - a.count || codeUnitOrder(a.box.key, b.box.key));
    const rows = crossings.map(({ box, count }): Row => (what === 'area' ? [box.address, box.name, count] : [box.address, box.name, box.layer, box.note]));
    return linked(id, label, hint, names, rows, crossings.map(({ typeOnly }) => typeOnly));
  };
  return [
    joined('takes', 'Takes', `every ${what} here it imports from${pairs}`, false),
    joined('taken-by', 'Taken by', `every ${what} here that imports from it${pairs}`, true),
  ];
}

/** What a page holds beside the map; each is drawn where it is there. */
export interface Beside {
  /** The record's source files, and where in the map each is. */
  readonly held?: PlacedModules | undefined;
  /** Why there are none, where the page knows better than that nothing was recorded. */
  readonly unrecorded?: string;
  /** Draws a package's own cases. */
  readonly testsOf?: ((name: string) => HTMLElement) | undefined;
  /** Counts what each package's own tests entered. */
  readonly own?: ViewOwn | undefined;
  /** Counts the functions at each grade. */
  readonly grades?: ViewGrades | undefined;
  /** Marks the packages the checkout edited; absent where the page is of no checkout. */
  readonly change?: ViewChange | undefined;
  /** Counts the commits that changed each package; absent where the page is of no checkout. */
  readonly landed?: ViewLanded | undefined;
  /** Counts the unmerged changes that edit each package; absent where they were not asked for. */
  readonly concurrent?: ViewConcurrent | undefined;
}

/** The pane of `map`, with what is `beside` it. */
export function mapPane(map: ViewMap, beside: Beside = {}): MapPane {
  const tab: Tabbed = (facts, element, tables = () => []) => ({ id: 'map', label: 'Map', tables, facts, ...(element === undefined ? {} : { element }) });
  if ('unread' in map) return { tab: tab(() => [['map', map.unread]]), detail: () => undefined };
  return drawnPane(map, beside, tab);
}

type Tabbed = (facts: Tab['facts'], element?: () => HTMLElement, tables?: Tab['tables']) => Tab;

function drawnPane(map: DrawnMap, { held: placed, unrecorded, testsOf, own: ownRead, grades, change, landed, concurrent }: Beside, tab: Tabbed): MapPane {
  const modules = placed?.modules;
  const found = once(() => (placed === undefined ? undefined : recordedBy(map, placed)));
  const recorded = () => found()?.packages;
  const recordedFolders = () => found()?.folders;
  const counts = ownRead === undefined || 'unread' in ownRead ? undefined : ownRead;
  const gaps = once(() => (counts === undefined ? [] : gapsOf(map, counts)));
  const named = new Map(map.packages.map((held) => [held.package, held]));
  const chosen: Chosen = { colour: 'area' };
  // On every page that draws the grades: the counts are there, and say nothing of a suite they leave out.
  const ungraded: ReturnType<Tab['facts']> = grades === undefined || 'unread' in grades || grades.left.length === 0 ? [] : [['not in the grades', grades.left.join('; ')]];
  const scope = map.scope;
  const notes: ReturnType<Tab['facts']> = [
    ...(scope === undefined ? [] : [['from', scope.from], ['starting files', scope.seeds], ['files reached', scope.files], ['package details', 'Package layers follow the imports shown. File roles and test counts cover the whole package.']] as const),
    ...(scope === undefined || scope.unresolved === 0 ? [] : [['incomplete imports', `${scope.unresolved} ${scope.unresolved === 1 ? 'file' : 'files'} with incomplete import data`] as const]),
    ...(scope === undefined || scope.unowned === 0 ? [] : [['files outside the package map', scope.unowned] as const]),
    ...(map.current ? [] : [['out of date', 'the source index moved after this map was made; `variance index` makes it again'] as const]),
    ...(change === undefined ? [] : [['this change', changeSaid(change)] as const]),
    ...(landed === undefined ? [] : [['commits', landedSaid(landed)] as const]),
    ...(concurrent === undefined ? [] : [['unmerged work', concurrentSaid(concurrent)] as const]),
    ...(concurrent === undefined || 'unread' in concurrent || concurrent.missed.length === 0 ? [] : [['not read whole', concurrent.missed.join(' ')] as const]),
    ...(modules === undefined ? [['tests', unrecorded ?? 'Nothing is recorded with regions, so the map cannot show what the tests entered; a recorded run adds that, and the tabs of the record.'] as const] : []),
    ...(ownRead !== undefined && 'unread' in ownRead && map.packages.length > 1 ? [['own tests', `what each package’s own tests entered is not counted: ${ownRead.unread}`] as const] : []),
    ...(counts === undefined || counts.left.length === 0 ? [] : [['not in the own-test counts', counts.left.join('; ')] as const]),
    ...(grades !== undefined && 'unread' in grades ? [['grades', `no function is graded: ${grades.unread}`] as const] : ungraded),
  ];
  const drawn = (picture: Picture, selected?: string): HTMLElement => mapOf(picture, map, { missing: modules === undefined ? unrecorded ?? 'nothing is recorded' : undefined, own: ownRead, gaps: gaps(), grades, change, landed, concurrent }, chosen, selected);
  const areaName = (id: string): string => (id === '' ? 'Map' : `${id} ${map.areas.find((area) => area.id === id)?.name ?? ''}`.trim());
  const steps = (areas: readonly string[]) => areas.map((id) => [areaName(id), id === '' ? 'map' : address('area', id)] as const);
  const roleFacts = (counts: readonly number[] = []) => counts.flatMap((files, at) => (files === 0 ? [] : [[`${map.roles[at]} files`, files] as const]));
  const reach = (own: Recorded | undefined) => [['regions recorded', own?.regions], ['regions a test entered', own?.entered]] as const;
  const entered = (held: MapPackage): ReturnType<Tab['facts']> => {
    const count = counts?.packages[held.directory];
    // The page that counts commits sets this share beside them, so there it says why it has none.
    if (counts === undefined) return landed === undefined ? [] : [['its own tests entered', ownRead !== undefined && 'unread' in ownRead ? `not counted: ${ownRead.unread}` : 'nothing recorded']];
    const why = counts.uncounted[held.directory];
    if (count === undefined) return [['its own tests entered', why === undefined ? 'nothing recorded' : `not counted: ${why}`]];
    const of = `of ${count.regions.toLocaleString('en-US')} regions`;
    return [['its own tests entered', `${percentOf(count.own, count.regions)}% ${of}`], ['any test entered', `${percentOf(count.any, count.regions)}% ${of}, in every recorded suite; entered is not checked`]];
  };
  const standing = once(() => standingOn(map));
  const standOn = (held: MapPackage): number => standing()(new Set([held.package])).size;
  const often = (held: MapPackage): ReturnType<Tab['facts']> =>
    landed === undefined ? [] : [['commits', 'unread' in landed ? `not read: ${landed.unread}` : `${landed.commits[held.directory] ?? 0} since ${landed.after}${landed.shallow ? ', of those this shallow clone holds' : ''}`], ['packages that stand on it', standOn(held)]];
  const unmerged = once(() => (concurrent === undefined ? {} : concurrentCounts(concurrent)));
  const beingEdited = (held: MapPackage): ReturnType<Tab['facts']> =>
    concurrent === undefined ? [] : [['unmerged changes', 'unread' in concurrent ? `not read: ${concurrent.unread}` : unmerged()[held.directory] ?? 0]];
  const unmergedAt = (held: MapPackage): readonly Table[] => {
    if (concurrent === undefined || unmerged()[held.directory] === undefined) return [];
    const changes = concurrentIn(concurrent, held.directory);
    return [
      listed({ id: 'unmerged', label: 'Unmerged changes that edit it', hint: 'every worktree and remote branch active in the window that edits a file of it, a worktree and its pushed branch as one; two of them in one package are no conflict' }, ['change', 'files of it'], changes.map(({ said, files }) => [said, files.length])),
      listed({ id: 'unmerged-files', label: 'Files they edit', hint: 'each change above with every file of it that change edits' }, ['change', 'file'], changes.flatMap(({ said, files }) => files.map((file) => [said, file]))),
    ];
  };
  const changed = once(() => {
    const commits = landed === undefined || 'unread' in landed ? {} : landed.commits;
    return map.packages.flatMap((held) => (commits[held.directory] === undefined ? [] : [{ held, count: commits[held.directory]! }])).sort((a, b) => b.count - a.count || codeUnitOrder(a.held.package, b.held.package));
  });
  const byCommits = (after: string): Table => ({
    id: 'landed',
    label: 'Packages by commits',
    hint: `every package a commit since ${after} changed source of, the most commits first; the packages that stand on it import it directly or through others, not from a test alone; a package’s page says why its share is blank`,
    count: changed().length,
    columns: [
      { name: 'package', at: (row) => changed()[row]?.held.package, link: (row) => address('package', changed()[row]!.held.package) },
      { name: 'commits', at: (row) => changed()[row]?.count },
      { name: 'packages that stand on it', at: (row) => (changed()[row] === undefined ? undefined : standOn(changed()[row]!.held)) },
      { name: 'its own tests entered, %', at: (row) => { const count = counts?.packages[changed()[row]?.held.directory ?? '']; return count === undefined ? undefined : percentOf(count.own, count.regions); } },
    ],
  });
  const everyGap = (): Table => {
    const table = listed({ id: 'gaps', label: 'Imports of a less-tested package', hint: 'every import that goes from a package to one whose own tests entered a smaller share of it, in every recorded suite; entered is not checked' }, ['package', 'own tests entered, %', 'imports', 'its own tests entered, %', 'gap'], gaps().map(({ from, to, high, low, gap }) => [from.package, high, to.package, low, gap]));
    const opens = (at: number) => (row: number): string => address('package', (at === 0 ? gaps()[row]!.from : gaps()[row]!.to).package);
    return { ...table, columns: table.columns.map((column, at) => (at === 0 || at === 2 ? { ...column, link: opens(at) } : column)) };
  };
  const gapsAt = (held: MapPackage): readonly Table[] => {
    if (counts?.packages[held.directory] === undefined) return [];
    const beside = (end: 'from' | 'to', share: 'high' | 'low'): Row[] => gaps().filter((gap) => gap[end === 'from' ? 'to' : 'from'] === held).map((gap) => [address('package', gap[end].package), gap[end].package, gap[share], gap.gap]);
    const names = ['package', 'its own tests entered, %', 'gap'];
    return [
      linked('less-tested', 'Less-tested packages it imports', 'their own tests entered a smaller share of them than its own tests did of it', names, beside('to', 'low')),
      linked('better-tested', 'Better-tested packages that import it', 'their own tests entered a larger share of them than its own tests did of it', names, beside('from', 'high')),
    ];
  };
  const files = (own: Recorded | undefined, what: string): Table[] => (modules === undefined ? [] : [rowsOf(modules, own?.rows ?? [], { id: `of-${what}`, label: 'Recorded files', hint: `each of its source files the record holds` })]);
  const box = (...parts: readonly (HTMLElement | undefined)[]): HTMLElement => {
    const made = document.createElement('div');
    made.append(...parts.filter((part) => part !== undefined));
    return made;
  };

  const area = (id: string): Detail | undefined => {
    if (!map.areas.some((one) => one.id === id)) return undefined;
    const parents = id.split('.').slice(0, -1).map((_, at, all) => all.slice(0, at + 1).join('.'));
    const held = packagesIn(map, id);
    if (held.length === 0) return undefined;
    const outer = pictureOf(map, recorded(), parents.at(-1) ?? '');
    return {
      title: areaName(id),
      element: () => box(trail(steps(['', ...parents])), drawn(pictureOf(map, recorded(), id))),
      facts: [['packages', held.length], ...ungraded],
      tables: [...(outer.kind === 'areas' ? around(outer, id, 'area') : []), linked('packages', 'Packages', 'every package in it', PACKAGE, packageRows(held))],
    };
  };

  const ofPackage = (name: string): Detail | undefined => {
    const held = named.get(name);
    if (held === undefined) return undefined;
    const above = trailOf(map, held);
    const own = recorded()?.get(held.directory);
    const takers = map.packages.filter((one) => one.takes.includes(name)).sort((a, b) => codeUnitOrder(a.package, b.package));
    const dependencies = held.takes.flatMap((taken) => named.get(taken) ?? []);
    const typeOnly = new Set(held.typeOnlyTakes);
    return {
      title: name,
      element: () => {
        const folders = foldersOf(held, recordedFolders());
        const way = trail(steps(above));
        const packages = [...new Set([held, ...dependencies, ...takers])];
        const highest = dependencies.reduce<MapPackage | undefined>((best, one) => best === undefined || highestFirst(one, best) < 0 ? one : best, undefined);
        const pinned = new Set(highest === undefined ? [name] : [name, highest.package]);
        const around = drawn(pictureAround(map, recorded(), above.at(-1) ?? '', packages, pinned), name);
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
      facts: [['directory', held.directory === '' ? '.' : held.directory], ['layer', held.layer], ['area', held.area], ...roleFacts(countsOf(held)), ...often(held), ...beingEdited(held), ...entered(held), ...reach(own), ...ungraded],
      tables: [
        linked('takes', 'Takes', 'every package it imports from', PACKAGE, packageRows(dependencies), dependencies.map((one) => typeOnly.has(one.package))),
        linked('taken-by', 'Taken by', 'every package that imports from it', PACKAGE, packageRows(takers), takers.map((one) => one.typeOnlyTakes?.includes(name) === true)),
        ...unmergedAt(held),
        ...gapsAt(held),
        ...files(own, 'package'),
      ],
    };
  };

  const ofFolder = (key: string): Detail | undefined => {
    const [name = '', folder = ''] = key.split(/#(.*)/su);
    const held = named.get(name);
    const one = held?.folders?.find((listedOne) => listedOne.folder === folder);
    const picture = held === undefined ? undefined : foldersOf(held, recordedFolders());
    if (held === undefined || one === undefined || picture === undefined) return undefined;
    const own = recordedFolders()?.get(directoryOf(held, folder));
    return {
      title: directoryOf(held, folder) || '.',
      element: () => box(trail([...steps(trailOf(map, held)), [name, address('package', name)]]), drawn(picture, folderKey(held, folder))),
      facts: [['package', name], ['layer', one.layer], ['folders in it, not drawn', one.unlisted || undefined], ...roleFacts(one.counts), ...reach(own), ...ungraded],
      tables: [...around(picture, key, 'folder'), ...files(own, 'folder')],
    };
  };

  const starting = (owners: readonly string[]) => {
    const packages = owners.map((name) => named.get(name)!)
      .sort(highestFirst);
    return linked('starting-packages', 'Starting packages', 'packages that own starting files, highest layer first', PACKAGE, packageRows(packages));
  };
  return {
    // One package is one box, so a repository of one opens on what it is made of.
    tab: tab(
      () => notes,
      () => drawn((map.scope === undefined && map.packages.length === 1 ? foldersOf(map.packages[0]!, recordedFolders()) : undefined) ?? pictureOf(map, recorded())),
      () => [
        ...(scope?.startPackages.length ? [starting(scope.startPackages)] : []),
        ...(landed === undefined || 'unread' in landed ? [] : [byCommits(landed.after)]),
        ...(counts === undefined ? [] : [everyGap()]),
      ],
    ),
    detail: (kind, key) => (kind === 'area' ? area(key) : kind === 'package' ? ofPackage(key) : ofFolder(key)),
  };
}
