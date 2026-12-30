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

import { recordedTimes } from '@variance-authority/sense/recorded';
import type { SuiteTimes } from '@variance-authority/sense/suites';
import { OperatorError } from '../exit.js';
import { mainlineMissed } from './mainline-base.js';
import { selectMainline, sharedWithMainline } from './mainline-selected.js';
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
}

/** Each recorded test file's milliseconds, or why there are none to read. */
export async function suiteTimes(request: TimesRequest): Promise<SuiteTimes> {
  const found = await recordedOrMainline(request, request.fetch === undefined ? {} : { fetch: request.fetch });
  if (request.fetch !== 'never' && found.missed !== undefined && !ALIKE.has(found.missed.miss.kind)) throw new OperatorError(mainlineMissed(found.missed));
  if (!found.held) return { recording: found.at, unread: 'nothing is recorded there' };
  return recordedTimes(found.at);
}

/**
 * Where the change starts for a record taken at `commit`, however the record is
 * named. A run on a branch moves its record to the branch's own head, from
 * where nothing has changed, so a commit past the mainline is read back to
 * where the branch left it. Nothing when no mainline is known here.
 */
export async function changeStart(request: { readonly root: string; readonly commit: string }): Promise<string | undefined> {
  const fork = await mainlineFork(request.root);
  return fork === undefined ? undefined : sharedWithMainline(request.root, request.commit, fork);
}

/** `HEAD`'s merge base with the mainline selected for this checkout, when one is. */
async function mainlineFork(root: string): Promise<string | undefined> {
  const chosen = await selectMainline(root);
  return 'unconfigured' in chosen ? undefined : chosen.named?.base;
}
