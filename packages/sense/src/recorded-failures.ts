/**
 * The test files a recorded run failed, from the record the run left.
 *
 * A record holds more than its run: a partial run is laid over the recording
 * before it, so a file counts only when the runs at the record's commit list it.
 */

// compass: variance-authority.reach

import { readFileSync } from 'node:fs';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { failedCase } from './recorded-attempts.js';
import { keptAttemptsOf } from './test-selection/attempts-kept.js';
import { newestRegions } from './test-selection/case-readings.js';
import { caseSectionsOf } from './test-selection/case-record.js';
import { readCommitRuns } from './test-selection/commit-runs.js';
import { askCoverageFile } from './test-selection/coverage-file.js';
import { decodeExecutionTests } from './test-selection/execution-format.js';
import type { Landing } from './test-selection/landings.js';

/** A test file the run failed. */
export interface RecordedFailure {
  readonly file: string;
  /** The cases whose last attempt failed, in code-unit order; empty for a file that ended before it reported any, and for an `unsure` one. */
  readonly cases: readonly string[];
  /** Present when the file reported cases and did not finish, and the record names no case that failed: a hook threw, or the run stopped early. */
  readonly unsure?: true;
  /** The files the failed cases entered and the file's preconditions; absent where the record does not say what a failed case entered. */
  readonly read?: readonly string[];
  /** The other files of the same run that passed, in code-unit order. */
  readonly beside: readonly string[];
}

/** The files the run recorded at `recording` did not finish with every case passed, in code-unit order. */
export async function recordedFailures(recording: string): Promise<readonly RecordedFailure[]> {
  const runs = await readCommitRuns(recording);
  // A failed file the earlier record held is one the run ran in part.
  const landed = runs === undefined ? undefined : new Set(runs.landings.flatMap(({ files, partly = [] }) => [...files, ...partly]));
  const ran = filesOf(recording).filter(({ file }) => landed === undefined || landed.has(file));
  const unfinished = new Map(ran.filter(({ complete }) => !complete).map(({ file, preconditions }) => [file, preconditions]));
  if (unfinished.size === 0) return [];
  const record = readFileSync(recording);
  const { attempts, index } = caseSectionsOf(record);
  const cases = index === undefined ? [] : decodeExecutionTests(record).filter(({ file }) => unfinished.has(file));
  // Rows come in attempt order, so the last of a case is its outcome.
  const kept = keptAttemptsOf(attempts, index, cases.map(({ id }) => id));
  const last = new Map((kept ?? []).map((row) => [row.case, row]));
  const failures = [...unfinished].map(([file, preconditions]) => {
    // The cases of an earlier run stay in the record beside the ones this run laid.
    const laid = laidOf(runs?.landings ?? [], file);
    const own = cases.filter((one) => one.file === file && laid?.includes(one.id) !== false);
    const failed = own.filter(({ id, stopped }) => failedCase(last.get(id), kept !== undefined, stopped) === true);
    const entered = failed.map(({ id }) => (newestRegions(index!, id) ?? []).map(([module]) => module));
    const known = entered.length > 0 && entered.every((files) => files.length > 0);
    return { file, cases: failed.map(({ name }) => name).sort(codeUnitOrder), ...(failed.length === 0 && own.length > 0 ? { unsure: true as const } : {}), ...(known ? { read: [...new Set([file, ...preconditions, ...entered.flat()])].sort(codeUnitOrder) } : {}) };
  });
  const beside = ran.filter(({ complete }) => complete).map(({ file }) => file).sort(codeUnitOrder);
  return failures.sort((left, right) => codeUnitOrder(left.file, right.file)).map((failure) => ({ ...failure, beside }));
}

/** The cases the runs laid of a file each ran in part; undefined when one ran the whole file or does not name them. */
function laidOf(landings: readonly Landing[], file: string): readonly string[] | undefined {
  const parts = landings.filter(({ files, partly }) => files.includes(file) || partly?.includes(file)).map(({ partly, cases }) => (partly?.includes(file) ? cases?.[file] : undefined));
  return parts.includes(undefined) ? undefined : parts.flatMap((ids) => ids ?? []);
}

/** Each test file of the record, whether its run finished with every case passed, and the names of its preconditions. */
function filesOf(recording: string): readonly { readonly file: string; readonly complete: boolean; readonly preconditions: readonly string[] }[] {
  return askCoverageFile(recording, (view) =>
    Array.from({ length: view.testPath.length }, (_, row) => {
      const complete = view.testComplete.at(row) === 1;
      const [from, to] = [view.testPreconditions.at(row), view.testPreconditions.at(row + 1)];
      return {
        file: view.string(view.testPath.at(row)),
        complete,
        preconditions: complete ? [] : Array.from({ length: to - from }, (_, at) => view.string(view.preconditionName.at(from + at))),
      };
    }));
}
