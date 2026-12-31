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
import { loadersByRegion } from './at-source.js';
import { addressKey } from './carried-rows.js';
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
  /**
   * The same for the modules every test rests on and no test file's own imports reach: a setup file, and what only
   * it imports. Absent: the imports could not be walked, and `uses` holds these too.
   */
  readonly setup?: readonly LoadUse[];
  /** Each recorded module whose text was not read, with why. */
  readonly unread: readonly { readonly file: string; readonly why: string }[];
  /** Test files the source tree does not hold, so what only they import may stand under `setup`. */
  readonly unplaced: readonly string[];
}

/** The records asked, and what tells a module the setup loaded from one a test imported. */
export interface LoadAsk {
  readonly records: readonly (RecordOfRows & { readonly snapshot: string })[];
  /** Only these files are named. Absent: every recorded module that is not a test file. */
  readonly scope?: ReadonlySet<string>;
  /** The files every test of a record rests on. */
  readonly harness: readonly string[];
  /** Which of `files` the imports of `entries` reach, an entry itself included; `null` when none of `entries` is held. Absent: no source tree was read. */
  readonly reaches?: (entries: string[], files: string[]) => readonly boolean[] | null;
}

/**
 * Each use loading ran in the records asked, joined to the test files whose
 * load ran it, with the setup's told apart from what a test file imported.
 */
export function loadUses(root: string, ask: LoadAsk): LoadUses {
  // A record of functions alone, or a use no region tells, says only that the code around the use ran. A test file
  // that ran the use in one suite settles it, in whichever order the suites are read.
  const rows = new Map<string, { readonly use: Omit<LoadUse, 'testFiles'>; readonly ran: Set<string>; readonly around: Set<string> }>();
  const unread = new Map<string, string>();
  const recorded = ask.records.map((record) => ({ record, ...askCoverageFile(record.snapshot, loadersOf) }));
  // A file one suite records as a test and another as a module is a test file in both.
  const testFiles = new Set(recorded.flatMap(({ tests }) => tests));
  for (const { record, loaders } of recorded) {
    const asked = [...loaders.keys()].filter((file) => !testFiles.has(file) && ask.scope?.has(file) !== false);
    for (const [file, sites] of loadSites(root, new Map(asked.map((one) => [one, record])))) {
      if ('unread' in sites) {
        unread.set(file, sites.unread);
        continue;
      }
      // Two suites may have run two texts of a file, so a use is joined by its region, the module it came
      // from and its place among those, never by its line.
      const nth = new Map<string, number>();
      const regions = loaders.get(file)!;
      // A record of functions alone holds no branch: the function or the module around one is asked instead.
      const placed = sites
        .filter((site) => site.from === undefined || !isBuiltin(site.from))
        .map((site) => ({ site, held: site.regions.findIndex((region) => regions.has(region)) }));
      if (placed.some(({ held }) => held === -1)) {
        unread.set(file, 'its text has a region the record does not hold');
        continue;
      }
      for (const { site, held } of placed) {
        const named = [file, site.regions[0], site.kind, site.name, site.from ?? ''].join('\0');
        const key = addressKey(named, nth);
        const entered = regions.get(site.regions[held]!)!;
        if (entered.length === 0) continue;
        let row = rows.get(key);
        if (row === undefined) {
          const { line, name, kind, from } = site;
          rows.set(key, (row = { use: { file, line, name, kind, ...(from === undefined ? {} : { from }) }, ran: new Set(), around: new Set() }));
        }
        const into = site.conditional || held > 0 ? row.around : row.ran;
        for (const test of entered) into.add(test);
      }
    }
  }
  const uses = [...rows.values()]
    .map(({ use, ran, around }): LoadUse => (ran.size > 0 ? { ...use, testFiles: ran.size } : { ...use, conditional: true, testFiles: around.size }))
    .sort((left, right) => right.testFiles - left.testFiles || codeUnitOrder(left.file, right.file) || left.line - right.line);
  const notRead = [...unread].map(([file, why]) => ({ file, why })).sort((left, right) => codeUnitOrder(left.file, right.file));
  if (ask.reaches === undefined) return { uses, unread: notRead, unplaced: [] };
  const told = setupModules([...new Set(uses.map((use) => use.file))], [...testFiles].sort(codeUnitOrder), ask.harness, ask.reaches);
  if (told === undefined) return { uses, unread: notRead, unplaced: [] };
  const { setup, unplaced } = told;
  return {
    uses: uses.filter((use) => !setup.has(use.file)),
    setup: uses.filter((use) => setup.has(use.file)),
    unread: notRead,
    unplaced,
  };
}

/** Who loaded each region of every module one record says was loaded, and the test files it names. */
function loadersOf(coverage: TestCoverageView) {
  const files = new Set(Array.from({ length: coverage.modulePath.length }, (_, row) => coverage.string(coverage.modulePath.at(row))));
  return {
    loaders: new Map([...files].map((file) => [file, loadersByRegion(coverage, file)] as const)
      .filter(([, regions]) => [...regions.values()].some((loaded) => loaded.length > 0))),
    tests: Array.from({ length: coverage.testPath.length }, (_, at) => testPathOf(coverage, at)),
  };
}

/**
 * The files of `modules` the harness reaches and no test file does, and the test files no walk could start from.
 * Undefined: the tree holds no file of the harness, so what it loaded is not known.
 */
function setupModules(
  modules: string[],
  testFiles: string[],
  harness: readonly string[],
  reaches: NonNullable<LoadAsk['reaches']>,
): { readonly setup: ReadonlySet<string>; readonly unplaced: readonly string[] } | undefined {
  if (harness.length === 0) return { setup: new Set(), unplaced: [] };
  const installed = reaches([...harness], modules);
  if (installed === null) return undefined;
  const under = modules.filter((_, at) => installed[at] === true);
  if (under.length === 0) return { setup: new Set(), unplaced: [] };
  const imported = reaches(testFiles, [...under, ...testFiles]);
  return {
    setup: new Set(under.filter((_, at) => imported?.[at] !== true)),
    unplaced: testFiles.filter((_, at) => imported?.[under.length + at] !== true),
  };
}
