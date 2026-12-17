// compass: variance-authority.reach.crossings
/**
 * Each package counted over its own regions, and whose tests called into them:
 * the one count `variance coverage --packages` prints and the Map of
 * `variance view` colours by.
 */

import {
  countCoverage,
  coverageByOwner,
  withoutTests,
  type CountedSuite,
  type OwnedFile,
  type SuiteKind,
  type TestHops,
} from '@variance-authority/sense/test-selection';
import { coverageSource, within, type CoverageSource, type EntryReading, type MissedEntry, type Scoped } from './coverage-source.js';

/** A package as a row reads it: its own count, or why it has none. */
export type CountedPackage = { readonly from: string; readonly own: CoverageSource } | MissedEntry;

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

/** Counts one part of the source over `suites`, with what the harness reaches told apart where `reach` names it. */
export function partCounter(suites: readonly CountedSuite[], reach: ReadonlySet<string> | undefined): (part: Scoped) => CoverageSource {
  // A test file is the test, not the package's code: each package's own and uses count leave it out.
  const sources = withoutTests(suites);
  const tests = new Set(suites.flatMap((one) => one.index.tests.map((test) => test.file)));
  return (part) => {
    const narrowed = sources.map((one) => ({ ...one, index: within(one.index, part.scope) }));
    // A file a suite runs as a test is no source the package failed to load, whatever its name.
    const sized = { ...part, sizes: part.sizes.filter((size) => !tests.has(size.file)) };
    return coverageSource(sized, narrowed.map((one) => one.index), countCoverage(narrowed), reach);
  };
}

/**
 * Who ran each file, for the files each package's own count holds: a file outside its owner's scope
 * is in no row's regions, so its parts would add to a row that does not count it.
 */
export function packageOwnership(
  suites: readonly CountedSuite[],
  ownerOf: (file: string) => string,
  entries: readonly (EntryReading | MissedEntry)[],
  walked?: TestHops,
): readonly OwnedFile[] {
  const scopes = new Map<string, ReadonlySet<string> | undefined>();
  for (const entry of entries) if (!('missed' in entry)) scopes.set(entry.from, entry.own.scope);
  return coverageByOwner(suites, ownerOf, walked).filter((file) => scopes.get(file.owner)?.has(file.file) ?? true);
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
