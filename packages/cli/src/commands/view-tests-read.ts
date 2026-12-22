// compass: variance-authority.reach.crossings
/** The cases of every recorded suite as `variance view` puts them in its page: who they are, how long they took, and how much code each entered. */

import type { ViewMap } from '@variance-authority/report/map';
import { existsSync, readFileSync } from 'node:fs';
import { casesReached } from '@variance-authority/sense/journeys';
import { nearestDirectories } from '@variance-authority/sense/code-map';
import { columnBytes, openSetColumns, sectionsOf, testAt } from '@variance-authority/sense/record';
import { stringsOf } from './view-cases.js';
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
  const string = stringsOf(columns);
  const owners = nearestDirectories(directories, columns.strings, columns.testFile);
  const { modules, packages } = casesReached(recording, directories);
  return Array.from(columns.testId, (_, row) => {
    const { file, name, duration } = testAt(columns, row, string);
    return { file, owner: owners[row]!, name, took: duration ?? null, modules: modules[row]!, reached: packages[row]! };
  });
}
