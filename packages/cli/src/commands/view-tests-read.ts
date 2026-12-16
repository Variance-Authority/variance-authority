// compass: variance-authority.reach.crossings
/** The cases of every recorded suite as `variance view` puts them in its page: who they are, how long they took, and how much code each entered. */

import { existsSync, readFileSync } from 'node:fs';
import { columnBytes, members, NO_DURATION, openSetColumns, sectionsOf, type SetColumns } from '@variance-authority/sense/record';
import { nearestAbove, type ViewMap } from './view-map.js';
import { each } from './view-rows.js';
import type { TestSuite, ViewTests } from './view-tests.js';

/** Every case of `recorded`, its code counted by the packages of `map`. */
export function readTests(recorded: readonly { readonly suite?: string; readonly recording: string }[], map: ViewMap): ViewTests {
  const packages = 'unread' in map ? [] : map.packages;
  const ownerOf = nearestAbove(packages.map(({ directory }) => directory));
  const place = new Map(packages.map(({ directory }, at) => [directory, at]));
  const packageOf = (file: string): number => place.get(ownerOf(file) ?? '\0') ?? -1;
  const files = new Map<string, number>();
  const suites: TestSuite[] = [];
  const held = { suite: [] as number[], file: [] as number[], name: [] as string[], took: [] as (number | null)[], modules: [] as number[], reached: [] as number[] };
  for (const { suite, recording } of recorded) {
    const named = suite === undefined ? {} : { name: suite };
    if (!existsSync(recording)) {
      suites.push({ ...named, cases: 0, unread: 'nothing is recorded' });
      continue;
    }
    let columns: SetColumns | undefined;
    try {
      const sections = sectionsOf(readFileSync(recording));
      columns = sections.found.has('cases') ? openSetColumns(columnBytes(sections, 'cases').slice()) : undefined;
      if (columns === undefined) throw new Error('its record has no case index');
    } catch (error) {
      suites.push({ ...named, cases: 0, unread: error instanceof Error ? error.message : String(error) });
      continue;
    }
    const { testFile, testName, testDuration } = columns;
    const string = stringsOf(columns);
    const { modules, reached } = enteredBy(columns, (module) => packageOf(string(columns.moduleFile[module]!)));
    for (let row = 0; row < testName.length; row += 1) {
      const file = string(testFile[row]!);
      if (!files.has(file)) files.set(file, files.size);
      const took = testDuration?.[row] ?? NO_DURATION;
      held.suite.push(suites.length);
      held.file.push(files.get(file)!);
      held.name.push(string(testName[row]!));
      held.took.push(took === NO_DURATION ? null : took);
      held.modules.push(modules[row]!);
      held.reached.push(reached[row]!);
    }
    suites.push({ ...named, cases: testName.length });
  }
  return {
    suites,
    files: [...files.keys()],
    filePackage: [...files.keys()].map(packageOf),
    packages: packages.map((one) => one.package),
    ...held,
    ...('unread' in map ? { unsized: map.unread } : {}),
  };
}

function stringsOf({ strings: { blob, offsets } }: SetColumns): (id: number) => string {
  const decoder = new TextDecoder();
  return each((id) => decoder.decode(blob.subarray(offsets[id]!, offsets[id + 1]!)));
}

/** How many modules each case entered, and in how many packages; modules no package holds are counted as one. */
function enteredBy({ testId, moduleFile, moduleBlocks, blockCalled, sets }: SetColumns, packageOf: (module: number) => number): { readonly modules: Uint32Array; readonly reached: Uint32Array } {
  const count = testId.length;
  const casesOf = each((set) => members(sets, set, count));
  /** Adds one to `into` for each case in any of `called`, however many of them hold it. */
  const add = (called: ReadonlySet<number>, into: Uint32Array): void => {
    const seen = new Uint8Array(count);
    for (const set of called) {
      for (const row of casesOf(set)) {
        if (seen[row] === 1) continue;
        seen[row] = 1;
        into[row]! += 1;
      }
    }
  };
  const [modules, reached] = [new Uint32Array(count), new Uint32Array(count)];
  const byPackage = new Map<number, Set<number>>();
  for (let module = 0; module < moduleFile.length; module += 1) {
    const called = new Set(blockCalled.subarray(moduleBlocks[module]!, moduleBlocks[module + 1]!));
    add(called, modules);
    const at = packageOf(module);
    const all = byPackage.get(at) ?? new Set<number>();
    byPackage.set(at, all);
    for (const set of called) all.add(set);
  }
  for (const called of byPackage.values()) add(called, reached);
  return { modules, reached };
}
