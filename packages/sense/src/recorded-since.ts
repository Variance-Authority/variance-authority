/** What one run did, from the record it left: the files it ran, their times and the ones it failed. */

// compass: variance-authority.reach

import { codeUnitOrder } from '@variance-authority/core/segment';
import { recordedTimes } from './recorded-durations.js';
import { failuresOver, landedFiles, type RecordedFailure } from './recorded-failures.js';
import { localRecordOf, readCommitRuns } from './test-selection/commit-runs-read.js';

export interface RecordedSince {
  /** Each test file that ran, in code-unit order, with its time in ms, or null where none was recorded. */
  readonly ran: ReadonlyMap<string, number | null>;
  /** The files that did not finish with every case passed, in code-unit order. */
  readonly failed: readonly RecordedFailure[];
}

/**
 * What the runs at `commit` recorded into `recording` at `after`, an instant in ms, or later.
 *
 * A run over uncommitted edits is kept beside the commits' record, and answers
 * for a file both hold. Nothing ran when `ran` is empty.
 */
export async function recordedSince(recording: string, commit: string | undefined, after: number): Promise<RecordedSince> {
  const ran = new Map<string, number | null>();
  const failed = new Map<string, RecordedFailure>();
  for (const record of [recording, localRecordOf(recording)]) {
    const runs = await readCommitRuns(record);
    if (runs === undefined || runs.commit !== commit) continue;
    const landed = landedFiles(runs.landings.filter(({ latest }) => latest !== undefined && Date.parse(latest) >= after));
    if (landed.length === 0) continue;
    const times = recordedTimes(record);
    if ('unread' in times) throw new Error(times.unread);
    for (const { file } of landed) {
      ran.set(file, times.times.get(file) ?? null);
      failed.delete(file);
    }
    for (const failure of failuresOver(record, landed)) failed.set(failure.file, failure);
  }
  return {
    ran: new Map([...ran].sort(([left], [right]) => codeUnitOrder(left, right))),
    failed: [...failed.values()].sort((left, right) => codeUnitOrder(left.file, right.file)),
  };
}
