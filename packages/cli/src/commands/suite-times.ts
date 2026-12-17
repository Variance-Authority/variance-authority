/**
 * The times a sharded run places its test files by: the per-file durations of
 * the record `selectSuite` reads, this checkout's own or the mainline's its
 * share holds, so a shard places by the record its selection was cut from.
 *
 * Every shard reads them on its own machine. An answer every shard reads alike
 * — no share, or a share that holds no record — leaves the times unread, and
 * the shards are placed by count. A share that did not answer, or answered
 * with what does not read, may answer the next shard, so it throws, even when
 * the primary checkout's record would stand in for it.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { recordedTimes } from '@variance-authority/sense';
import type { SuiteTimes } from '@variance-authority/sense/test-selection';
import { OperatorError } from '../exit.js';
import { mainlineMissed } from './mainline-base.js';
import { mainlineFork } from './select-local.js';
import { recordedOrMainline } from './suite-base.js';

/** The misses every shard reads alike: nothing published, or no share configured. */
const ALIKE: ReadonlySet<string> = new Set(['absent', 'unconfigured']);

/** Where the times are read: a directory inside the checkout, and whose record. */
export interface TimesRequest {
  readonly root: string;
  readonly suite?: string;
  /** Read the record under this checkout's own, as a shard's selection does (`SuiteRequest.beneath`). */
  readonly beneath?: boolean;
  /**
   * Read only what this machine holds, and fetch and repin nothing: a run that
   * orders its files by the times, and takes the same files without them.
   */
  readonly fetch?: 'never';
  /** Name where the change the run is for starts (`SuiteTimes.from`), for a run that orders its files by their distance from it. */
  readonly from?: true;
}

/** Each recorded test file's milliseconds, or why there are none to read. */
export async function suiteTimes(request: TimesRequest): Promise<SuiteTimes> {
  const found = await recordedOrMainline(request, request.fetch === undefined ? {} : { fetch: request.fetch });
  if (request.fetch !== 'never' && found.missed !== undefined && !ALIKE.has(found.missed.miss.kind)) throw new OperatorError(mainlineMissed(found.missed));
  if (!found.held) return { recording: found.at, unread: 'nothing is recorded there' };
  const times = recordedTimes(found.at);
  if (request.from !== true || 'unread' in times || times.commit === undefined) return times;
  return { ...times, from: await startOf(request.root, times.commit) };
}

/**
 * Where the change starts for a record taken at `commit`. A run on a branch
 * moves its record to the branch's own head, from where nothing has changed, so
 * a commit past the mainline is read back to where the branch left it.
 */
async function startOf(root: string, commit: string): Promise<string> {
  try {
    const fork = await mainlineFork(root);
    if (fork === undefined) return commit;
    return (await promisify(execFile)('git', ['merge-base', commit, fork], { cwd: root })).stdout.trim();
  } catch {
    return commit;
  }
}
