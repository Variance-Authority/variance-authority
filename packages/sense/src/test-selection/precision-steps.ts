// compass: variance-authority.reach
/**
 * The steps `suites.<name>.precision` names: how finely a suite's selection
 * decides which tests to skip. Each reads the same record and import graph, and
 * each runs every test a finer one runs.
 */

/**
 * The steps of precision, coarsest first. A test runs when:
 * - `file`: it imports a changed file, through others or not, or loaded one.
 * - `symbol`: the same walk, by the exports the change moved, or it loaded one.
 * - `file-use`: it loaded a changed file.
 * - `function-use`: it entered the function around a changed region; top level
 *   is read as at `region-use`.
 * - `region-use`, the default: it entered the region a changed line is in.
 */
export const PRECISION_STEPS = ['file', 'symbol', 'file-use', 'function-use', 'region-use'] as const;

/** One of {@link PRECISION_STEPS}. */
export type Precision = (typeof PRECISION_STEPS)[number];

/** Whether `precision` adds what the import graph reaches to the `file-use` reading. */
export function byRelations(precision: Precision | undefined): precision is 'file' | 'symbol' {
  return precision === 'file' || precision === 'symbol';
}
