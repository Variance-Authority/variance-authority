// compass: variance-authority.reach.crossings
/** The cases of every recorded suite as `variance view` puts them in its page: who they are, how long they took, and how much code each entered. */

import { existsSync, readFileSync } from 'node:fs';
import { nearestDirectories } from '@variance-authority/sense';
import { columnBytes, members, NO_DURATION, openSetColumns, sectionsOf, type SetColumns } from '@variance-authority/sense/record';
import type { ViewMap } from './view-map.js';
import { each } from './view-rows.js';
import type { TestSuite, ViewTests } from './view-tests.js';

/** Every case of `recorded`, its code counted by the packages of `map`. */
export function readTests(recorded: readonly { readonly suite?: string; readonly recording: string }[], map: ViewMap): ViewTests {
  const packages = 'unread' in map ? [] : map.packages;
  const directories = packages.map(({ directory }) => directory);
  const files = new Map<string, number>();
  const filePackage: number[] = [];
  const suites: TestSuite[] = [];
  const held = { suite: [] as number[], file: [] as number[], name: [] as string[], took: [] as (number | null)[], modules: [] as number[], reached: [] as number[] };
  for (const { suite, recording } of recorded) {
    const named = suite === undefined ? {} : { name: suite };
    if (!existsSync(recording)) {
      suites.push({ ...named, cases: 0, unread: 'nothing is recorded' });
      continue;
    }
    let cases: readonly Case[];
    try {
      cases = casesOf(recording, directories);
    } catch (error) {
      suites.push({ ...named, cases: 0, unread: error instanceof Error ? error.message : String(error) });
      continue;
    }
    for (const { file, owner, name, took, modules, reached } of cases) {
      if (!files.has(file)) {
        files.set(file, files.size);
        filePackage.push(owner);
      }
      held.suite.push(suites.length);
      held.file.push(files.get(file)!);
      held.name.push(name);
      held.took.push(took);
      held.modules.push(modules);
      held.reached.push(reached);
    }
    suites.push({ ...named, cases: cases.length, ...(cases.length === 0 ? { unread: 'its record holds no case' } : {}) });
  }
  return {
    suites,
    files: [...files.keys()],
    filePackage,
    packages: packages.map((one) => one.package),
    ...held,
    ...('unread' in map ? { unsized: map.unread } : {}),
  };
}

interface Case {
  readonly file: string;
  /** The package its file is in, by position; -1 for none. */
  readonly owner: number;
  readonly name: string;
  readonly took: number | null;
  readonly modules: number;
  readonly reached: number;
}

/** The cases of one record, their code counted by the package directories `directories`; read whole before any is kept: a damaged record can open and still fail at a later column. */
function casesOf(recording: string, directories: readonly string[]): readonly Case[] {
  const sections = sectionsOf(readFileSync(recording));
  const columns = sections.found.has('cases') ? openSetColumns(columnBytes(sections, 'cases').slice()) : undefined;
  if (columns === undefined) throw new Error('its record has no case index');
  const { testFile, testName, testDuration } = columns;
  const string = stringsOf(columns);
  const owners = nearestDirectories(directories, columns.strings, testFile);
  const { modules, reached } = enteredBy(columns, nearestDirectories(directories, columns.strings, columns.moduleFile));
  return Array.from(testName, (name, row) => {
    const took = testDuration?.[row] ?? NO_DURATION;
    return { file: string(testFile[row]!), owner: owners[row]!, name: string(name), took: took === NO_DURATION ? null : took, modules: modules[row]!, reached: reached[row]! };
  });
}

function stringsOf({ strings: { blob, offsets } }: SetColumns): (id: number) => string {
  const decoder = new TextDecoder();
  return each((id) => decoder.decode(blob.subarray(offsets[id]!, offsets[id + 1]!)));
}

/** How many modules each case entered, and in how many of the packages `owners` gives its modules; a module no package holds adds to the first alone. */
function enteredBy({ testId, moduleFile, moduleBlocks, blockCalled, sets }: SetColumns, owners: Int32Array): { readonly modules: Uint32Array; readonly reached: Uint32Array } {
  const count = testId.length;
  const inSet = each((set) => members(sets, set, count));
  /** Adds one to `into` for each case in any of `called`, however many of them hold it. */
  const add = (called: ReadonlySet<number>, into: Uint32Array): void => {
    const seen = new Uint8Array(count);
    for (const set of called) {
      for (const row of inSet(set)) {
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
    const at = owners[module]!;
    if (at === -1) continue;
    const all = byPackage.get(at) ?? new Set<number>();
    byPackage.set(at, all);
    for (const set of called) all.add(set);
  }
  for (const called of byPackage.values()) add(called, reached);
  return { modules, reached };
}
