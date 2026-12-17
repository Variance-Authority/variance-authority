// compass: variance-authority/runtime/attention
import type { Spill } from './scope.js';
import { importOf } from './own.js';

/** Each file's package, in the order asked; nothing for a file in none. Asked once, for every file a reading names. */
export type PackagesOf = (files: readonly string[]) => readonly (string | undefined)[];

/** Two packages, by what the imports of the first from the second load for nothing. */
export interface PackagePair {
  /** The importing package, as `packagesOf` names it. */
  readonly importer: string;
  readonly imported: string;
  /** The lines of those imports' spills, counted as {@link Spill.lines} counts them. */
  readonly lines: number;
  /** How many test files load some of them. */
  readonly files: number;
  /** How many imports they come in through. */
  readonly imports: number;
  readonly heaviest: { readonly importer: string; readonly imported: string; readonly lazy?: true; readonly lines: number };
}

/**
 * The spills an import between two packages brought in, summed by the two,
 * heaviest first. An import inside one package, or with an end in none, is in
 * no pair. `spills` are heaviest first, so a pair's first is its heaviest.
 */
export function packagePairs(spills: readonly Spill[], packagesOf: PackagesOf): readonly PackagePair[] {
  const ends = [...new Set(spills.flatMap(({ cause }) => (cause?.kind === 'import' ? [cause.importer, cause.imported] : [])))];
  if (ends.length === 0) return [];
  const packages = packagesOf(ends);
  const packageOf = new Map(ends.map((file, at) => [file, packages[at]]));
  const pairs = new Map<string, Omit<PackagePair, 'lines' | 'files' | 'imports'> & { lines: number; imports: number; files: Set<string> }>();
  for (const { cause, lines, files } of spills) {
    if (cause?.kind !== 'import') continue;
    const importer = packageOf.get(cause.importer);
    const imported = packageOf.get(cause.imported);
    if (importer === undefined || imported === undefined || importer === imported) continue;
    const key = `${importer}\0${imported}`;
    let pair = pairs.get(key);
    if (pair === undefined) {
      const { kind: _, ...heaviest } = cause;
      pairs.set(key, (pair = { importer, imported, lines: 0, files: new Set(), imports: 0, heaviest: { ...heaviest, lines } }));
    }
    pair.lines += lines;
    pair.imports += 1;
    for (const file of files) pair.files.add(file);
  }
  return [...pairs.values()]
    .map((pair) => ({ ...pair, files: pair.files.size }))
    .sort((a, b) => b.lines - a.lines || (a.importer < b.importer ? -1 : a.importer > b.importer ? 1 : a.imported < b.imported ? -1 : 1));
}

/** How many pairs the text names; the JSON names every one. */
const PAIRS_SHOWN = 5;

export function formatPairs(pairs: readonly PackagePair[]): readonly string[] {
  const lines = (some: readonly PackagePair[]): number => some.reduce((sum, pair) => sum + pair.lines, 0);
  const folded = pairs.slice(PAIRS_SHOWN);
  return [
    `Between packages, the same lines by the two packages of each import: ${pairs.length} pair(s), ${lines(pairs)} line(s).`,
    ...pairs.slice(0, PAIRS_SHOWN).map((pair) =>
      `  ${pair.importer} imports ${pair.imported}: ${pair.lines} line(s) in ${pair.files} test file(s), most by ${importOf(pair.heaviest)}`),
    ...(folded.length === 0 ? [] : [`  and ${folded.length} more: ${lines(folded)} line(s)`]),
    'These are the lines these tests do without; the product may still need them when it runs.',
  ];
}
