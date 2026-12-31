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
import { extname } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { Relations } from '@variance-authority/core/relate';
import { MODULE_EXTENSIONS } from '../read.js';
import { loadersByRegion } from './at-source.js';
import { addressKey } from './carried-rows.js';
import { hopsOver } from './coverage-distance.js';
import { askCoverageFile } from './coverage-file.js';
import type { TestCoverageView } from './format-view.js';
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
  /** Test files whose load ran it, before their first test; under `conditional`, ran the code around it. */
  readonly testFiles: number;
  /** The record says the code around it ran and not whether it did: an operand or a branch with no region of its own. */
  readonly conditional?: true;
}

/** What loading ran, the most test files first. */
export interface LoadUses {
  readonly uses: readonly LoadUse[];
  /** The same for the modules every test rests on and no test file's own imports reach: a setup file, and what only it imports. */
  readonly setup: readonly LoadUse[];
  /** Each recorded module whose text was not read, with why. */
  readonly unread: readonly { readonly file: string; readonly why: string }[];
  /** Setup and test files the graph does not hold, so what they import is not told apart. */
  readonly unplaced: readonly string[];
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
      const sites = read.get(file) ?? { unread: isModule(file) ? 'the checkout no longer holds it' : 'it is not JavaScript or TypeScript' };
      if ('unread' in sites) {
        unread.set(file, sites.unread);
        continue;
      }
      // Two suites may have run two texts of a file, so a use is joined by its region and its place in it, never by its line.
      const nth = new Map<string, number>();
      const regions = loaders.get(file)!;
      for (const site of sites) {
        if (site.from !== undefined && isBuiltin(site.from)) continue;
        const named = [file, site.regions[0], site.kind, site.name].join('\0');
        const key = addressKey(named, nth);
        // A record of functions alone holds no branch: the function or the module around one is asked instead.
        const held = site.regions.findIndex((region) => regions.has(region));
        if (held === -1) {
          unread.set(file, 'the record holds none of the regions its text has');
          break;
        }
        const ran = regions.get(site.regions[held]!)!;
        if (ran.length === 0) continue;
        let row = rows.get(key);
        if (row === undefined) {
          const { line, name, kind, from } = site;
          const conditional = site.conditional || held > 0;
          rows.set(key, (row = { use: { file, line, name, kind, ...(from === undefined ? {} : { from }), ...(conditional ? { conditional } : {}) }, testFiles: new Set() }));
        }
        for (const test of ran) row.testFiles.add(test);
      }
    }
  }
  const { setup, unplaced } = setupModules(loadedBy, ask);
  const uses = [...rows.values()]
    .map(({ use, testFiles }): LoadUse => ({ ...use, testFiles: testFiles.size }))
    .sort((left, right) => right.testFiles - left.testFiles || codeUnitOrder(left.file, right.file) || left.line - right.line);
  return {
    uses: uses.filter((use) => !setup.has(use.file)),
    setup: uses.filter((use) => setup.has(use.file)),
    unread: [...unread].map(([file, why]) => ({ file, why })).sort((left, right) => codeUnitOrder(left.file, right.file)),
    unplaced,
  };
}

/** Whether `file` is of a kind that imports and is read: a JSON file every test rests on loads nothing. */
function isModule(file: string): boolean {
  return MODULE_EXTENSIONS.includes(extname(file));
}

/** What one record says of every module's load, and the test files it names. */
function loadersOf(coverage: TestCoverageView) {
  return {
    loaders: loadersByRegion(coverage),
    tests: new Set(Array.from({ length: coverage.testPath.length }, (_, at) => testPathOf(coverage, at))),
  };
}

/**
 * The loaded modules the harness reaches and no test file does, each walked
 * over the imports of what was loaded, and the files no walk could start from:
 * what only such a file imports may stand in the wrong list.
 */
function setupModules(loadedBy: ReadonlyMap<string, ReadonlySet<string>>, { harness, relations }: LoadAsk): { readonly setup: ReadonlySet<string>; readonly unplaced: readonly string[] } {
  const loaded = new Set([...loadedBy.values()].flatMap((files) => [...files]));
  const installed = hopsOver(new Map(harness.filter(isModule).map((entry) => [entry, loaded])), { relations });
  const setup = new Set([...installed.hops.values()].flatMap((reached) => [...reached.keys()]));
  if (setup.size === 0) return { setup, unplaced: installed.unplaced };
  const imported = hopsOver(loadedBy, { relations });
  for (const reached of imported.hops.values()) for (const file of reached.keys()) setup.delete(file);
  return { setup, unplaced: [...installed.unplaced, ...imported.unplaced].sort(codeUnitOrder) };
}
