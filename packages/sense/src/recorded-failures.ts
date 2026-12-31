/**
 * The test files a recorded run failed, from the record the run left.
 *
 * A record holds more than its run: a partial run is laid over the recording
 * before it, so a file counts only when the runs at the record's commit list it.
 */

// compass: variance-authority.reach

import { codeUnitOrder } from '@variance-authority/core/segment';
import { native } from './addon.js';
import type { NativeLandedFile } from './native-recorded-failures.js';
import { failedCase } from './recorded-attempts.js';
import { readCommitRuns } from './test-selection/commit-runs-read.js';
import type { Landing } from './test-selection/landings.js';
import { whyAbsent } from './test-selection/native-modules.js';

/** A test file the run failed. */
export interface RecordedFailure {
  readonly file: string;
  /** The cases whose last attempt failed, in code-unit order; empty for a file that ended before it reported any, and for an `unsure` one. */
  readonly cases: readonly string[];
  /** Present when the file reported cases and did not finish, and the record names no case that failed: a hook threw, or the run stopped early. */
  readonly unsure?: true;
  /** The file, its preconditions and every file it loaded or called into; absent where the record holds none that it loaded. */
  readonly read?: readonly string[];
  /** The other files of the same run that passed, in code-unit order. */
  readonly beside: readonly string[];
}

/** The files the run recorded at `recording` did not finish with every case passed, in code-unit order. */
export async function recordedFailures(recording: string): Promise<readonly RecordedFailure[]> {
  const runs = await readCommitRuns(recording);
  return failuresOver(recording, runs === undefined ? undefined : landedFiles(runs.landings));
}

/** The files among `landed`, or among all the recording holds when absent, that did not finish with every case passed. */
export function failuresOver(recording: string, landed: NativeLandedFile[] | undefined): readonly RecordedFailure[] {
  const failuresOf = native()?.recordedFailuresOf;
  if (failuresOf === undefined) throw new Error(`reading a record's failures requires the Sense native addon: ${whyAbsent('recordedFailuresOf')}`);
  const { unfinished, kept, beside } = failuresOf(recording, landed);
  return unfinished.map(({ file, cases, read }) => {
    const failed = cases.filter(({ ended, stopped }) => failedCase(ended === undefined ? undefined : { ended }, kept, stopped) === true);
    return { file, cases: failed.map(({ name }) => name).sort(codeUnitOrder), ...(failed.length === 0 && cases.length > 0 ? { unsure: true as const } : {}), ...(read === undefined ? {} : { read }), beside };
  });
}

/** Every file the runs landed, with the cases they laid of one each ran in part; no cases when a run ran the whole file or does not name them. */
export function landedFiles(landings: readonly Landing[]): NativeLandedFile[] {
  const landed = new Map<string, string[] | undefined>();
  for (const { files, partly = [], cases } of landings) {
    // A failed file the earlier record held is one the run ran in part.
    const parts = new Set(partly);
    for (const file of files) if (!parts.has(file)) landed.set(file, undefined);
    for (const file of parts) {
      const laid = cases?.[file];
      const held = landed.has(file) ? landed.get(file) : [];
      if (laid === undefined || held === undefined) landed.set(file, undefined);
      else {
        for (const id of laid) held.push(id);
        landed.set(file, held);
      }
    }
  }
  return Array.from(landed, ([file, cases]) => (cases === undefined ? { file } : { file, cases }));
}
