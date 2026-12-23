// compass: variance-authority.reach
/**
 * Whether the run that last ran one case ran over the text the checkout holds
 * of each of some files, as {@link ranOf} reads the runs record beside the
 * case's record: each file is read from disk and judged as one the case
 * entered, and the case is dated by the run that last ran it. Nothing runs.
 */

import type { CaseOver } from '@variance-authority/sense/grow';
import type { ExecutionTest } from '@variance-authority/sense/execution';
import { ranOf } from './covering-ran.js';
import { runsOnce, type RunsRead } from './record-runs.js';

/**
 * `held` when the case's newest run ran over the text on disk of every one of
 * `files`, `{ other }` naming those it ran over another text of, a file gone
 * from disk among them, or why that is not known. `record` is the record the
 * case was read from, and `at` the commit it names.
 */
export async function caseRanOver(
  root: string,
  record: { readonly from: string; readonly at?: string },
  test: Pick<ExecutionTest, 'id' | 'file' | 'name'>,
  files: readonly string[],
  runs: RunsRead = runsOnce(record.from, root),
): Promise<CaseOver> {
  const { at } = record;
  const { ran } = await ranOf({ changed: files.map((file) => ({ file, regions: [], cases: [test as ExecutionTest] })) }, {
    root,
    snapshot: at === undefined ? undefined : record.from,
    at,
    runs,
  });
  if (ran === undefined) return { unknown: 'the record names no run of it' };
  if ('unread' in ran) return { unknown: ran.unread };
  if (ran.unheld !== undefined && ran.unheld.length > 0) return { other: ran.unheld };
  const stand = ran.stands[0];
  if (stand?.text === 'held') return 'held';
  if (stand?.text === 'other') return { other: [...stand.other ?? [], ...stand.absent ?? []] };
  return { unknown: stand?.unknown ?? 'the runs record holds no text it ran over' };
}
