// compass: variance-authority.reach
/**
 * The questions a caller asks of a snapshot on disk, each read where it lies.
 *
 * Every one opens the file through {@link askCoverageFile} and hands the view to
 * the query that owns the answer, so none of them decodes more than it asked.
 */
import { askCoverageFile } from './coverage-file.js';
import { deviationFromView, type DeviationOptions, type VariationDeviation } from './deviation.js';
import { distanceFromView, type DistanceOptions, type TestDistance } from './distance.js';
import { instrumentedRows } from './lookup.js';
import { ignoredBy, routeOf } from './route.js';
import { namedAs } from './stages.js';
import type { Change } from './change.js';
import { narrowByChangeFromView, narrowByExecutionFromView, selectTestFilesFromView } from './select.js';
import type { ExecutionNarrowing, ExecutionNarrowingOptions } from './narrowing.js';

/**
 * Query one persisted coverage snapshot and return whole test-file paths.
 * Only the section index and strings present in the result are decoded.
 *
 * Hand the file graph in through `options.relations` and a changed file no
 * probe can sit in — a stylesheet, an image — is answered by the module that
 * imports it; without it, such a file selects nothing, and only
 * `narrowByExecution` says so.
 */
export async function selectTestFiles(
  file: string,
  diff: string,
  options: ExecutionNarrowingOptions = {},
): Promise<readonly string[]> {
  return askCoverageFile(file, (coverage) => selectTestFilesFromView(coverage, diff, options));
}

/**
 * The same query, plus the tests the snapshot is entitled to speak for, what it
 * could not answer, and why each selected test is there.
 *
 * Read this rather than `selectTestFiles` whenever the answer will *exclude*
 * something. See `ExecutionNarrowing`. The change is a diff, or a value a
 * caller already read (`change.ts`).
 */
export async function narrowByExecution(
  file: string,
  diff: string | Change,
  options: ExecutionNarrowingOptions = {},
): Promise<ExecutionNarrowing> {
  return askCoverageFile(file, (coverage) => narrowingOf(coverage, diff, options));
}

const narrowingOf = (coverage: Parameters<typeof narrowByExecutionFromView>[0], diff: string | Change, options: ExecutionNarrowingOptions): ExecutionNarrowing =>
  typeof diff === 'string' ? narrowByExecutionFromView(coverage, diff, options) : narrowByChangeFromView(coverage, diff, options);

/**
 * The files of `changed` the snapshot holds no measurement of, under any name
 * it may hold them by, so only the import graph says which tests they reach. A
 * file some test declares is among them: the declaration names that test, and
 * no importer. Empty in a suite that declines relations; an ignored file is
 * never here.
 */
export async function filesLeftToRelations(
  file: string,
  changed: readonly string[],
  options: Pick<ExecutionNarrowingOptions, 'root' | 'knownAs' | 'unmeasured' | 'ignore'> = {},
): Promise<readonly string[]> {
  return askCoverageFile(file, (coverage) => {
    const ignored = new Set(ignoredBy(options.ignore, changed));
    const { knownAs = (one: string) => [one] } = namedAs(coverage, options, changed);
    return changed.filter((one) => !ignored.has(one) && routeOf(instrumentedRows(coverage, knownAs(one)).size > 0, options.unmeasured) === 'relations');
  });
}

/**
 * The same query, and how far the change had to travel to reach each test it
 * selected.
 *
 * One read, because the two answers come off the same columns and a caller that
 * asked twice would decode the snapshot twice to join a reading to the narrowing
 * it was derived from.
 */
export async function distanceByExecution(
  file: string,
  diff: string | Change,
  options: ExecutionNarrowingOptions & DistanceOptions = {},
): Promise<{ readonly narrowing: ExecutionNarrowing; readonly distances: readonly TestDistance[] }> {
  return askCoverageFile(file, (coverage) => {
    const narrowing = narrowingOf(coverage, diff, options);
    return { narrowing, distances: distanceFromView(coverage, narrowing, options) };
  });
}

/** Compare per-test execution slices with the static code each test can reach. */
export async function deviationOfTests(
  file: string,
  options: DeviationOptions,
): Promise<VariationDeviation> {
  return askCoverageFile(file, (coverage) => deviationFromView(coverage, options));
}
