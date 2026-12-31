// compass: variance-authority.reach.crossings
/**
 * What the recorded modules use while they load, and how many test files paid
 * for it: `variance coverage --at-load`.
 *
 * The addon says what a module's text evaluates as it loads
 * (`native/src/load_sites.rs`): each call, construction and `extends`, with the
 * region it stands in. The record says which test files entered that region
 * before their first test. A use whose region no test file entered then did not
 * run at load and is not named: a handler handed to a registration stands in
 * the text exactly as a mapper that ran does, and only the record parts them.
 */

import { isBuiltin } from 'node:module';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { Relations } from '@variance-authority/core/relate';
import { askCoverageFile } from './coverage-file.js';
import type { TestCoverageView } from './format-view.js';
import { hopsFromTest } from './from-test.js';
import { testPathOf } from './lookup.js';
import { loadSites, type LoadSite, type RecordOfRows } from './region-effects.js';

/** One use a module makes as it loads. */
export interface LoadUse {
  readonly file: string;
  /** In the numbers of the text the record ran over. */
  readonly line: number;
  /** The name used, as it is written there. */
  readonly name: string;
  readonly kind: LoadSite['kind'];
  /** The specifier the name came from; absent for the module's own. */
  readonly from?: string;
  /** Test files whose load ran it, before their first test. */
  readonly testFiles: number;
}

/** What loading ran, the most test files first. */
export interface LoadUses {
  readonly uses: readonly LoadUse[];
  /** The same for the modules every test rests on and no test file's own imports reach: a setup file, and what only it imports. */
  readonly setup: readonly LoadUse[];
  /** Each recorded module whose text was not read, with why. */
  readonly unread: readonly { readonly file: string; readonly why: string }[];
}

/** The records asked, and what tells a module the setup loaded from one a test imported. */
export interface LoadAsk {
  readonly records: readonly (RecordOfRows & { readonly snapshot: string })[];
  /** Only these files are named. Absent: every recorded module that is not a test file. */
  readonly scope?: ReadonlySet<string>;
  readonly relations: Relations;
  /** The files every test of a record rests on. */
  readonly harness: readonly string[];
}

/** Per module, the test files that entered each region of it before their first test, by the region's address. */
type Loaders = ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>;

export function loadUses(root: string, ask: LoadAsk): LoadUses {
  const rows = new Map<string, { readonly use: Omit<LoadUse, 'testFiles'>; readonly testFiles: Set<string> }>();
  const unread = new Map<string, string>();
  const loadedBy = new Map<string, Set<string>>();
  for (const record of ask.records) {
    const { loaders, tests } = askCoverageFile(record.snapshot, loadersOf);
    for (const [file, regions] of loaders) {
      for (const test of new Set([...regions.values()].flat())) {
        let files = loadedBy.get(test);
        if (files === undefined) loadedBy.set(test, (files = new Set()));
        files.add(file);
      }
    }
    const asked = [...loaders.keys()].filter((file) => !tests.has(file) && ask.scope?.has(file) !== false);
    const read = loadSites(root, new Map(asked.map((one) => [one, record])));
    for (const file of asked) {
      const sites = read.get(file) ?? { unread: 'the checkout no longer holds it' };
      if ('unread' in sites) {
        unread.set(file, sites.unread);
        continue;
      }
      // Two suites may have run two texts of a file, so a use is joined by its region and its place in it, never by its line.
      const nth = new Map<string, number>();
      for (const site of sites) {
        if (site.from !== undefined && isBuiltin(site.from)) continue;
        const named = [file, site.address, site.kind, site.name].join('\0');
        const at = (nth.get(named) ?? 0) + 1;
        nth.set(named, at);
        const ran = loaders.get(file)!.get(site.address);
        if (ran === undefined) continue;
        const key = `${named}\0${at}`;
        let row = rows.get(key);
        if (row === undefined) {
          const { line, name, kind, from } = site;
          rows.set(key, (row = { use: { file, line, name, kind, ...(from === undefined ? {} : { from }) }, testFiles: new Set() }));
        }
        for (const test of ran) row.testFiles.add(test);
      }
    }
  }
  const setupOnly = setupModules(loadedBy, ask);
  const uses = [...rows.values()]
    .map(({ use, testFiles }): LoadUse => ({ ...use, testFiles: testFiles.size }))
    .sort((left, right) => right.testFiles - left.testFiles || codeUnitOrder(left.file, right.file) || left.line - right.line);
  return {
    uses: uses.filter((use) => !setupOnly.has(use.file)),
    setup: uses.filter((use) => setupOnly.has(use.file)),
    unread: [...unread].map(([file, why]) => ({ file, why })).sort((left, right) => codeUnitOrder(left.file, right.file)),
  };
}

/** The test files that loaded each region of each module one snapshot holds, and the test files it names. */
function loadersOf(coverage: TestCoverageView): { readonly loaders: Loaders; readonly tests: ReadonlySet<string> } {
  const tests = Array.from({ length: coverage.testPath.length }, (_, at) => testPathOf(coverage, at));
  // The rows name pooled sets, and most modules of a suite share a few of them.
  const pooled = new Map<number, readonly string[]>();
  const loaders = new Map<string, Map<string, readonly string[]>>();
  for (let row = 0; row < coverage.modulePath.length; row += 1) {
    const regions = new Map<string, readonly string[]>();
    const seen = new Map<string, number>();
    const end = coverage.moduleBlocks.at(row + 1);
    for (let block = coverage.moduleBlocks.at(row); block < end; block += 1) {
      const base = `${coverage.string(coverage.blockName.at(block))}\0${coverage.string(coverage.blockPath.at(block))}`;
      const nth = (seen.get(base) ?? 0) + 1;
      seen.set(base, nth);
      const set = coverage.blockLoadedSet.at(block);
      let ran = pooled.get(set);
      if (ran === undefined) pooled.set(set, (ran = [...coverage.crossings.members(set)].map((test) => tests[test]!)));
      if (ran.length > 0) regions.set(`${base}\0${nth}`, ran);
    }
    if (regions.size === 0) continue;
    const file = coverage.string(coverage.modulePath.at(row));
    const held = loaders.get(file);
    if (held === undefined) loaders.set(file, regions);
    else for (const [address, ran] of regions) held.set(address, [...new Set([...(held.get(address) ?? []), ...ran])]);
  }
  return { loaders, tests: new Set(tests) };
}

/**
 * The loaded modules the harness reaches and no test file does, each walked
 * over the imports of what was loaded. A test file whose imports the graph
 * does not hold reaches nothing, so it moves no module out of the setup.
 */
function setupModules(loadedBy: ReadonlyMap<string, ReadonlySet<string>>, { harness, relations }: LoadAsk): ReadonlySet<string> {
  const loaded = new Set([...loadedBy.values()].flatMap((files) => [...files]));
  const setup = new Set<string>();
  for (const entry of harness) {
    const reached = hopsFromTest(entry, loaded, { relations });
    if (!('because' in reached)) for (const file of reached.keys()) setup.add(file);
  }
  for (const [test, files] of loadedBy) {
    if (setup.size === 0) break;
    const reached = hopsFromTest(test, files, { relations });
    if (!('because' in reached)) for (const file of reached.keys()) setup.delete(file);
  }
  return setup;
}
