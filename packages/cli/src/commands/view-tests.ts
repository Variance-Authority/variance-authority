// compass: variance-authority.reach.crossings
/**
 * The cases of every recorded suite, sorted into rows by how much code each
 * entered or how long it took. Nothing here draws; `view-tests-draw.ts` does.
 *
 * A row says how large or how slow a case is, never what kind of test it is:
 * a suite's kind is declared, and the declared name is what colours it.
 */

/** One record the cases came from. */
export interface TestSuite {
  /** Absent where the checkout declares no suites. */
  readonly name?: string;
  /** How many cases it holds; they follow those of the suite before it. */
  readonly cases: number;
  /** Why its cases are not here. */
  readonly unread?: string;
}

/** Every case of every recorded suite, a column to each thing known of it. */
export interface ViewTests {
  readonly suites: readonly TestSuite[];
  readonly files: readonly string[];
  /** The package each of `files` is in, by position in `packages`; -1 for none. */
  readonly filePackage: readonly number[];
  readonly packages: readonly string[];
  readonly suite: readonly number[];
  readonly file: readonly number[];
  readonly name: readonly string[];
  /** Milliseconds; null where the runner gave none. */
  readonly took: readonly (number | null)[];
  /** How many source files it entered a recorded region of, and in how many packages. */
  readonly modules: readonly number[];
  readonly reached: readonly number[];
  /** Why no case has a size. */
  readonly unsized?: string;
}

export type Rows = 'size' | 'time';

interface Tier {
  readonly name: string;
  readonly holds: (tests: ViewTests, row: number) => boolean;
}

const sized = (low: number, high: number) => (tests: ViewTests, row: number): boolean => tests.modules[row]! > 1 && tests.reached[row]! >= low && tests.reached[row]! <= high;
const lasting = (from: number, to: number) => (tests: ViewTests, row: number): boolean => {
  const took = tests.took[row]!;
  return took !== null && took >= from && took < to;
};

/** The largest first, as a pyramid is drawn. */
const TIERS: Readonly<Record<Rows, readonly Tier[]>> = {
  size: [
    { name: '4 or more packages', holds: sized(4, Infinity) },
    { name: '2–3 packages', holds: sized(2, 3) },
    { name: 'one package', holds: sized(1, 1) },
    { name: 'one file', holds: (tests, row) => tests.modules[row] === 1 },
  ],
  time: [
    { name: 'over 10 s', holds: lasting(10_000, Infinity) },
    { name: '1–10 s', holds: lasting(1_000, 10_000) },
    { name: '0.1–1 s', holds: lasting(100, 1_000) },
    { name: '10–100 ms', holds: lasting(10, 100) },
    { name: 'under 10 ms', holds: lasting(0, 10) },
  ],
};

/** One row of the picture. */
export interface Row {
  readonly name: string;
  /** Its cases, in the record's order. */
  readonly cases: readonly number[];
  /** How many cases each suite has in it, and their milliseconds. */
  readonly count: readonly number[];
  readonly took: readonly number[];
  /** How many of each suite's cases carry a time, which `took` is the sum of. */
  readonly timed: readonly number[];
}

const inside = (tests: ViewTests, within: string | undefined): ((row: number) => boolean) => {
  if (within === undefined) return () => true;
  const at = tests.packages.indexOf(within);
  return (row) => at !== -1 && tests.filePackage[tests.file[row]!] === at;
};

/** Every case, or those whose test file is in package `within`, in rows by `by`. */
export function shapeOf(tests: ViewTests, by: Rows, within?: string): readonly Row[] {
  const tiers = TIERS[by];
  const wanted = inside(tests, within);
  const rows = tiers.map(({ name }) => ({ name, cases: [] as number[], count: tests.suites.map(() => 0), took: tests.suites.map(() => 0), timed: tests.suites.map(() => 0) }));
  tests.name.forEach((_, row) => {
    const at = wanted(row) ? tiers.findIndex(({ holds }) => holds(tests, row)) : -1;
    if (at === -1) return;
    const held = rows[at]!;
    const suite = tests.suite[row]!;
    held.cases.push(row);
    held.count[suite]! += 1;
    const took = tests.took[row]!;
    if (took === null) return;
    held.took[suite]! += took;
    held.timed[suite]! += 1;
  });
  return rows;
}

/**
 * The cases `by` has no row for or no time to add: those that entered nothing,
 * those that ran several files and none in a package, and those that carry no time.
 */
export function leftOut(tests: ViewTests, by: Rows, within?: string): { readonly nothing: number; readonly unpackaged: number; readonly untimed: number } {
  const wanted = inside(tests, within);
  let [nothing, unpackaged, untimed] = [0, 0, 0];
  tests.name.forEach((_, row) => {
    if (!wanted(row)) return;
    if (by === 'size' && tests.modules[row] === 0) nothing += 1;
    else if (by === 'size' && tests.modules[row]! > 1 && tests.reached[row] === 0) unpackaged += 1;
    else if (tests.took[row] === null) untimed += 1;
  });
  return { nothing, unpackaged, untimed };
}
