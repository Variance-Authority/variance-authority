/** What one run did, from the record it left: the files it ran, their times and the ones it failed. */

// compass: variance-authority.reach

import { codeUnitOrder } from '@variance-authority/core/segment';
import { recordedTimes } from './recorded-durations.js';
import { failuresOver, landedFiles, type RecordedFailure } from './recorded-failures.js';
import { readCommitRuns } from './test-selection/commit-runs-read.js';

export interface RecordedSince {
  /** Each test file that ran, in code-unit order, with its time in ms, or null where none was recorded. */
  readonly ran: ReadonlyMap<string, number | null>;
  /** The files that did not finish with every case passed, in code-unit order. */
  readonly failed: readonly RecordedFailure[];
}

/**
 * What the runs at `commit` recorded into `recording` at `after`, an instant in ms, or later.
 *
 * A run over uncommitted edits is not one of them: it ran a text no commit
 * holds. Nothing ran when `ran` is empty.
 */
export async function recordedSince(recording: string, commit: string | undefined, after: number): Promise<RecordedSince> {
  const runs = await readCommitRuns(recording);
  const landed = runs === undefined || runs.commit !== commit
    ? []
    : landedFiles(runs.landings.filter(({ latest }) => latest !== undefined && Date.parse(latest) >= after));
  if (landed.length === 0) return { ran: new Map(), failed: [] };
  const times = recordedTimes(recording);
  if ('unread' in times) throw new Error(times.unread);
  const files = landed.map(({ file }) => file).sort(codeUnitOrder);
  return { ran: new Map(files.map((file) => [file, times.times.get(file) ?? null])), failed: failuresOver(recording, landed) };
}
