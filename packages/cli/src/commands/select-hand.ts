/**
 * The reading one run makes once and hands to every shard.
 *
 * Ordinary readings carry the addon's answer, which each pull-request wave cuts
 * its own leg from (#2828).
 * A tested queue prices one leg, so it hands on that leg's finished answer
 * and the coordinates the shard checks before using it (#2872).
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { decodeHandedSelection, encodeHandedSelection } from '@variance-authority/sense/suites';
import { OperatorError } from '../exit.js';
import { headOf } from '../share-lines.js';
import { suiteAnswer, type SuiteReading, type SuiteRequest } from './select-suite.js';
import type { ReadOnce } from './select-recorded.js';
import type { TestSelection } from './select.js';
import { namedSuite } from './suite-record.js';

interface QueueIdentity {
  readonly head: string;
  readonly suite: string | null;
  readonly base: string;
  readonly tested: string;
}

interface QueueReading {
  readonly identity: QueueIdentity;
  readonly reading: TestSelection;
  readonly whole: readonly string[];
}

type HandedReading = { readonly read?: string } &
  ({ readonly once: ReadOnce } | { readonly queue: QueueReading });

export async function handReading(file: string, reading: HandedReading, placement?: SuiteRequest['placementRead']): Promise<void> {
  if ('queue' in reading && placement !== undefined && placement.read !== reading.read) {
    throw new OperatorError(`The merge queue's placement and selection must read the same record. Placement read ${placement.read ?? 'none'} and selection read ${reading.read ?? 'none'}.`);
  }
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, encodeHandedSelection(reading));
}

/** A shard refuses unreadable input rather than selecting apart from its siblings. */
export async function handedReading(file: string): Promise<HandedReading> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    throw new OperatorError(`the reading this shard was handed, ${file}, cannot be read (${(error as NodeJS.ErrnoException).code ?? String(error)}), so it would select apart from its siblings`);
  }
  let parsed: ReturnType<typeof decodeHandedSelection<ReadOnce, QueueReading>>;
  try {
    parsed = decodeHandedSelection<ReadOnce, QueueReading>(text);
  } catch {
    throw new OperatorError(`the reading this shard was handed, ${file}, is not JSON, so it would select apart from its siblings`);
  }
  if (parsed.kind === 'ordinary') {
    return { once: parsed.once, ...(parsed.read === undefined ? {} : { read: parsed.read }) };
  }
  if (parsed.kind === 'tested' && (parsed.read === undefined || typeof parsed.read === 'string') && finished(parsed.queue)) {
    return { queue: parsed.queue, ...(parsed.read === undefined ? {} : { read: parsed.read }) };
  }
  throw new OperatorError(`the reading this shard was handed, ${file}, is not a reading this build writes (version ${String(parsed.version)})`);
}

/** Full IDs let the shard compare the merge inputs without opening either object. */
export async function queueIdentity(file: string, request: SuiteRequest, suite?: string | null): Promise<QueueIdentity> {
  const { root, since: base, ranAt: tested } = request;
  if (!commitId(base) || !commitId(tested)) {
    throw new OperatorError(`the merge queue reading ${file} needs full Git commit IDs for the base and tested commit`);
  }
  const head = await headOf(root);
  if (head === undefined) throw new OperatorError(`the merge queue reading ${file} needs a checkout with a readable HEAD`);
  const name = suite === undefined ? request.suite ?? (await namedSuite(root)).name ?? null : suite;
  return { head, suite: name, base, tested };
}

export async function queueAnswer(
  file: string,
  request: SuiteRequest,
  { queue, read }: Extract<HandedReading, { queue: QueueReading }>,
): Promise<SuiteReading> {
  const actual = await queueIdentity(file, request);
  for (const key of ['head', 'suite', 'base', 'tested'] as const) {
    if (actual[key] !== queue.identity[key]) {
      throw new OperatorError(`the merge queue reading ${file} names a different ${key === 'head' ? 'HEAD' : key}. It names ${queue.identity[key]}, but the shard names ${actual[key]}`);
    }
  }
  const leg = queue.reading.leg;
  const to = leg === undefined ? undefined : (leg.to ?? Number.MAX_SAFE_INTEGER);
  if (leg?.from !== request.atDistance?.from || to !== request.atDistance?.to || request.placeAtDistance !== undefined) {
    throw new OperatorError(`the merge queue reading ${file} must use the single distance leg the planner priced`);
  }
  const answer = suiteAnswer(queue.reading, queue.whole);
  return { ...answer, handed: true, ...(read === undefined ? {} : { read }) };
}

function commitId(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(value);
}

function names(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((name) => typeof name === 'string');
}

/** Refuse a partial answer before the runner can act on its admission sets. */
function finished(queue: QueueReading | undefined): queue is QueueReading {
  const identity = queue?.identity;
  const reading = queue?.reading;
  if (!commitId(identity?.head) || !commitId(identity.base) ||
    !commitId(identity.tested) || (identity.suite !== null && typeof identity.suite !== 'string') || !names(reading?.skip)) return false;
  const { leg } = reading;
  if (leg !== undefined && (!Number.isSafeInteger(leg?.from) || leg.from < 0 ||
    (leg.to !== undefined && (!Number.isSafeInteger(leg.to) || leg.to < leg.from)))) return false;
  return names(queue?.whole) && names(reading.notes) && typeof reading.because === 'string' &&
    (reading.only === undefined || names(reading.only)) && (reading.left === undefined || names(reading.left));
}
