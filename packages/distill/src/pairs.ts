// compass: variance-authority/runtime/attention
import type { NativeDistillScope } from '@variance-authority/sense/test-selection';
import { importOf } from './own.js';

/**
 * Two packages, by what the first brought in from the second for nothing. The
 * first is the package of the import that owns the code; the second is the
 * first other package every way from that import to the code enters. The
 * import need not cross itself: an index nothing used owns what its package's
 * files import elsewhere. What the second package brings in from a third is
 * counted here too, since it comes through this crossing.
 */
export interface PackagePair {
  /** The importing package's directory, `.` at the root. */
  readonly importer: string;
  readonly imported: string;
  /** The lines, counted as {@link Spill.lines} counts them. */
  readonly lines: number;
  /** How many test files load some of them. */
  readonly files: number;
  /** The import that owns the most of them, as the scope's spills name it. */
  readonly heaviest: { readonly importer: string; readonly imported: string; readonly lazy?: true; readonly lines: number };
}

const directory = (name: string): string => (name === '' ? '.' : name);

export function pairOf(pair: NativeDistillScope['pairs'][number]): PackagePair {
  return {
    importer: directory(pair.importer),
    imported: directory(pair.imported),
    lines: pair.lines,
    files: pair.files,
    heaviest: {
      importer: pair.heaviestImporter,
      imported: pair.heaviestImported,
      ...(pair.heaviestLazy ? { lazy: true as const } : {}),
      lines: pair.heaviestLines,
    },
  };
}

/** How many pairs the text names; the JSON names every one. */
const PAIRS_SHOWN = 5;

export function formatPairs(pairs: readonly PackagePair[]): readonly string[] {
  const lines = (some: readonly PackagePair[]): number => some.reduce((sum, pair) => sum + pair.lines, 0);
  const folded = pairs.slice(PAIRS_SHOWN);
  return [
    `Between packages, what those imports bring in from one other package: ${pairs.length} pair(s), ${lines(pairs)} line(s).`,
    ...pairs.slice(0, PAIRS_SHOWN).map((pair) =>
      `  ${pair.importer} from ${pair.imported}: ${pair.lines} line(s) in ${pair.files} test file(s), most behind ${importOf(pair.heaviest)}`),
    ...(folded.length === 0 ? [] : [`  and ${folded.length} more: ${lines(folded)} line(s)`]),
    'These are the lines these tests do without; the product may still need them when it runs.',
  ];
}
