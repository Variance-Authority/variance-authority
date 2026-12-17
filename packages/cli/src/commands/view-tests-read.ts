// compass: variance-authority.reach.crossings
/** The cases of every recorded suite as `variance view` puts them in its page: who they are, how long they took, and how much code each entered. */

import { existsSync, readFileSync } from 'node:fs';
import { casesReached, nearestDirectories } from '@variance-authority/sense';
import { columnBytes, NO_DURATION, openSetColumns, sectionsOf, type SetColumns } from '@variance-authority/sense/record';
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
  const { modules, packages } = casesReached(recording, directories);
  return Array.from(testName, (name, row) => {
    const took = testDuration?.[row] ?? NO_DURATION;
    return { file: string(testFile[row]!), owner: owners[row]!, name: string(name), took: took === NO_DURATION ? null : took, modules: modules[row]!, reached: packages[row]! };
  });
}

function stringsOf({ strings: { blob, offsets } }: SetColumns): (id: number) => string {
  const decoder = new TextDecoder();
  return each((id) => decoder.decode(blob.subarray(offsets[id]!, offsets[id + 1]!)));
}
