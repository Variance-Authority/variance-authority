// compass: variance-authority.reach.crossings
/**
 * Each package counted over its own regions, and whose tests called into them:
 * the one count `variance coverage --packages` prints and the Map of
 * `variance view` colours by.
 */

import type { ScopeCount } from '@variance-authority/sense';
import {
  countCoverageByFile,
  coverageByOwner,
  withoutTests,
  type CountedSuite,
  type OwnedFile,
  type SuiteKind,
  type TestHops,
} from '@variance-authority/sense/test-selection';
import type { EntrySource, ListedEntries, MissedEntry } from './coverage-source.js';

/** One directory counted on its own: its own files, and everything they reach. */
export interface CountedEntry {
  readonly from: string;
  readonly own: EntrySource;
  readonly uses: EntrySource;
}

/** Every listed directory counted, and which recorded file its owner's own count holds. */
export interface CountedEntries {
  /** Each directory that owns a product source file, or that the index holds nothing under. */
  readonly entries: readonly (CountedEntry | MissedEntry)[];
  /** Whether `file`'s regions are in its owner's own count: false for a file its owner's seeds do not reach. */
  readonly inOwnScope: (file: string, owner: string) => boolean;
}

/** A package as a row reads it: its own count, or why it has none. */
export type CountedPackage = { readonly from: string; readonly own: EntrySource } | MissedEntry;

export interface PackageRow {
  readonly from: string;
  /** The package's own count: its regions, a file no suite loaded among them, and what ran, as the `own` table counts them. */
  readonly regions: number;
  readonly ran: number;
  /** Of `ran`, the regions that ran before reach: in the coverage, and in no part. */
  readonly before: number;
  /** Regions some case called into. */
  readonly run: number;
  readonly own: number;
  readonly others: number;
  readonly by: Map<string, number>;
  /** Per kind of suite, the regions its own tests of that kind ran. */
  readonly kinds: Map<SuiteKind, number>;
  /** The regions the nearest of its own tests that ran them stood within one hop of. */
  readonly near: number;
}

/**
 * Every listed directory counted over `suites`, twice: its own files, and
 * everything it reaches along the imports, with what `reach` names told apart.
 * The addon walks every directory in one pass and returns sums: a test file is
 * the test, not the package's code, so neither count holds it.
 */
export function countEntries(listed: ListedEntries, suites: readonly CountedSuite[], reach: ReadonlySet<string> | undefined): CountedEntries {
  const byFile = countCoverageByFile(withoutTests(suites));
  const recorded = [...byFile.keys()];
  const counts = [...byFile.values()];
  const counted = listed.tree.packageScopes({
    root: listed.root,
    packages: listed.directories,
    harness: reach === undefined ? [] : [...reach],
    tests: [...new Set(suites.flatMap((one) => one.index.tests.map((test) => test.file)))],
    recorded,
    regions: counts.map((count) => count.regions),
    run: counts.map((count) => count.run),
    older: counts.map((count) => count.older),
    notKnown: counts.map((count) => count.notKnown),
  });
  const parted = suites.some((one) => one.textOf !== undefined);
  const source = (from: string, seeds: EntrySource['seeds'], unmatched: readonly string[] | null | undefined, count: ScopeCount): EntrySource => {
    const before = reach === undefined ? 0 : count.before.regions;
    return {
      from,
      seeds,
      ...(unmatched === undefined || unmatched === null || unmatched.length === 0 ? {} : { unmatched }),
      files: count.files,
      ...(reach === undefined ? {} : { before: count.before }),
      unloaded: count.unloaded,
      ran: count.run + before,
      regions: count.regions + before + count.unloaded.regions,
      ...(parted ? { over: { this: count.run - count.older - count.notKnown, older: count.older, notKnown: count.notKnown } } : {}),
    };
  };
  const entries = counted.packages.flatMap((one): (CountedEntry | MissedEntry)[] => {
    if (typeof one.missed === 'string') return [{ from: one.directory, missed: one.missed }];
    if (one.own == null || one.uses == null || one.own.held === 0) return [];
    return [{ from: one.directory, own: source(one.directory, one.seeds, one.unmatched, one.own), uses: source(one.directory, one.seeds, one.unmatched, one.uses) }];
  });
  // A file whose owner no entry counts is in no row, so nothing narrows it.
  const kept = new Set(entries.flatMap((entry) => ('missed' in entry ? [] : [entry.from])));
  const at = new Map(recorded.map((file, index) => [file, index]));
  return {
    entries,
    inOwnScope: (file, owner) => !kept.has(owner) || counted.ownedInScope[at.get(file) ?? -1] === true,
  };
}

/**
 * Who ran each file, for the files each package's own count holds: a file outside its owner's scope
 * is in no row's regions, so its parts would add to a row that does not count it.
 */
export function packageOwnership(
  suites: readonly CountedSuite[],
  ownerOf: (file: string) => string,
  inOwnScope: CountedEntries['inOwnScope'],
  walked?: TestHops,
): readonly OwnedFile[] {
  return coverageByOwner(suites, ownerOf, walked).filter((file) => inOwnScope(file.file, file.owner));
}

/** Each package the reading listed, summed over the files it owns. */
export function packageRows(entries: readonly CountedPackage[], ownership: readonly OwnedFile[]): readonly PackageRow[] {
  if (ownership.length === 0) return [];
  return entries.flatMap((entry) => {
    if ('missed' in entry) return [];
    const files = ownership.filter((file) => file.owner === entry.from);
    return [summedRow(entry.from, { regions: entry.own.regions, ran: entry.own.ran, before: entry.own.before?.regions ?? 0 }, files.map((file) => ({
      ...file, near: file.near ?? 0,
    })))];
  });
}

/** What one file, or one package, adds to a row. */
type Part = Pick<OwnedFile, 'run' | 'own' | 'others' | 'by' | 'kinds'> & { readonly near: number };

/** A row over the given own count, its parts added up. */
export function summedRow(from: string, { regions, ran, before }: { readonly regions: number; readonly ran: number; readonly before: number }, parts: readonly Part[]): PackageRow {
  const row = { from, regions, ran, before, run: 0, own: 0, others: 0, by: new Map<string, number>(), kinds: new Map<SuiteKind, number>(), near: 0 };
  for (const part of parts) {
    row.run += part.run;
    row.own += part.own;
    row.others += part.others;
    row.near += part.near;
    add(row.by, part.by);
    add(row.kinds, part.kinds ?? {});
  }
  return row;
}

/** `counts` added into `into`, key by key. */
export function add<Key extends string>(into: Map<Key, number>, counts: Readonly<Partial<Record<Key, number>>>): void {
  for (const [key, regions] of Object.entries(counts) as [Key, number][]) into.set(key, (into.get(key) ?? 0) + regions);
}
