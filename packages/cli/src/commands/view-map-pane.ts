// compass: variance-authority.reach.crossings
/** The Map tab, and what a package opens: the map with it selected, and the tables about it. */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { mapOf, type Chosen } from './view-map-draw.js';
import { recordedBy, type MapPackage, type ViewMap } from './view-map.js';
import type { Tab } from './view-panes.js';
import { address, listed, once, rowsOf, type Detail, type Table } from './view-rows.js';

export interface MapPane {
  readonly tab: Tab;
  detail(name: string): Detail | undefined;
}

/** The pane of `map`, coloured by `modules`, the record's source files, where there are any. */
export function mapPane(map: ViewMap, modules: Table | undefined): MapPane {
  const tab = (facts: Tab['facts'], element?: () => HTMLElement): Tab => ({ id: 'map', label: 'Map', tables: () => [], facts, ...(element === undefined ? {} : { element }) });
  if ('unread' in map) return { tab: tab(() => [['map', map.unread]]), detail: () => undefined };
  const recorded = once(() => (modules === undefined ? undefined : recordedBy(map.packages, modules)));
  const named = new Map(map.packages.map((held) => [held.package, held]));
  const chosen: Chosen = { colour: 'area', find: '' };
  const notes: ReturnType<Tab['facts']> = [
    ...(map.current ? [] : [['out of date', 'the source index moved after this map was made; `variance index` makes it again'] as const]),
    ...(modules === undefined ? [['tests', 'Nothing is recorded with regions, so the map cannot show what the tests entered; a recorded run adds that, and the tabs of the record.'] as const] : []),
  ];
  const about = (id: string, label: string, hint: string, held: readonly MapPackage[]): Table => {
    const table = listed({ id, label, hint }, ['package', 'layer', 'area', 'directory'], held.map((one) => [one.package, one.layer, one.area, one.directory]));
    return { ...table, columns: table.columns.map((column, at) => (at === 0 ? { ...column, link: (row: number) => address('package', held[row]!.package) } : column)) };
  };
  return {
    tab: tab(() => notes, () => mapOf(map, recorded(), chosen)),
    detail: (name) => {
      const held = named.get(name);
      if (held === undefined) return undefined;
      const took = held.takes.flatMap((taken) => named.get(taken) ?? []);
      const takers = map.packages.filter((one) => one.takes.includes(name)).sort((a, b) => codeUnitOrder(a.package, b.package));
      const own = recorded()?.get(name);
      return {
        title: name,
        element: () => mapOf(map, recorded(), chosen, name),
        facts: [
          ['directory', held.directory === '' ? '.' : held.directory],
          ['layer', held.layer],
          ['area', held.area],
          ...(held.roles ?? []).filter(({ files }) => files > 0).map(({ role, files }) => [`${role} files`, files] as const),
          ['regions recorded', own?.regions],
          ['regions a test entered', own?.entered],
        ],
        tables: [
          about('takes', 'Takes', 'every package it imports from', took),
          about('taken-by', 'Taken by', 'every package that imports from it', takers),
          ...(modules === undefined ? [] : [rowsOf(modules, own?.rows ?? [], { id: 'of-package', label: 'Recorded files', hint: 'each of its source files the record holds' })]),
        ],
      };
    },
  };
}
