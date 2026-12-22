// compass: variance-authority.reach.crossings
/**
 * Whether a run that left a file's other projects out may answer for the file.
 *
 * A row names a file, and a complete one retires all the record held for it.
 * Each project's cases are cases of their own, so the run of one says nothing
 * of the others: while the record holds a left-out project, the file's row is
 * incomplete, which keeps its crossings and selects it until every project ran.
 * A project the record never held has nothing to lose, so a record that one
 * project alone feeds still narrows.
 */

// TODO: only Playwright's reporter names the projects a run left out. Jest's
// `--selectProjects` and the `--project` of Vitest and Rstest still land whole.

import { existsSync } from 'node:fs';
import type { FreshCases } from './case-landing.js';
import { casesRecordedOver } from './case-record.js';
import { idPrefix } from './cases.js';
import { laidProbes } from './commit-runs.js';
import type { CoverageTest } from './coverage.js';
import { decodeExecutionTests } from './execution-format.js';
import type { RunCoverage } from './format.js';

/** The run as it may land on the record at `coverageFile`, which the caller holds. */
export function unlessLeftOut<Cases extends FreshCases | undefined>(
  coverageFile: string,
  run: { readonly current: RunCoverage; readonly cases: Cases },
  leftOut: ReadonlyMap<string, readonly string[]> | undefined,
): { readonly current: RunCoverage; readonly cases: Cases } {
  if (leftOut === undefined || leftOut.size === 0 || !existsSync(coverageFile)) return run;
  const index = casesRecordedOver(coverageFile).index;
  const left = new Set([...leftOut.values()].flat());
  const held = index === undefined ? undefined : new Set(decodeExecutionTests(index).flatMap(({ id, file }) =>
    [...left].filter((project) => id.startsWith(idPrefix(file, project === '' ? undefined : project)))));
  const named = new Set(run.cases === undefined ? [] : decodeExecutionTests(run.cases.fresh).map(({ file }) => file));
  // Crossings no case is named for, in the record or in this run's file, may be a left-out project's.
  const spoiled = ({ file }: CoverageTest) =>
    leftOut.get(file)?.some((project) => held === undefined || !named.has(file) || held.has(project)) === true;
  if (!run.current.tests.some((test) => test.complete && spoiled(test))) return run;
  const tests = run.current.tests.map((test) => (spoiled(test) ? { ...test, complete: false } : test));
  return {
    // A run that laid no module lands its cases alone and retires no row.
    current: laidProbes(run.current) === undefined ? run.current : { ...run.current, tests },
    cases: run.cases === undefined ? run.cases : { ...run.cases, run: { ...run.cases.run, tests } },
  };
}
