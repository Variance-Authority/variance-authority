/**
 * The reading one run makes once and hands to every shard.
 *
 * Ordinary readings carry selection input for pull-request waves (#2828).
 * A tested queue prices one leg, so it hands on that leg's finished answer
 * and the coordinates the shard checks before using it (#2872).
 */

import { readFile, writeFile } from 'node:fs/promises';
import { decodeHandedSelection, encodeHandedSelection, type HandedSelection } from '@variance-authority/sense/test-selection';
import { OperatorError } from '../exit.js';
import { headOf } from '../share-lines.js';
import { suiteAnswer, type SuiteReading, type SuiteRequest } from './select-suite.js';
import type { SelectInput, TestSelection } from './select.js';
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

type HandedReading = HandedSelection<SelectInput, QueueReading>;

export async function handReading(file: string, reading: HandedReading): Promise<void> {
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
  let parsed: ReturnType<typeof decodeHandedSelection>;
  try {
    parsed = decodeHandedSelection(text);
  } catch {
    throw new OperatorError(`the reading this shard was handed, ${file}, is not JSON, so it would select apart from its siblings`);
  }
  const { version, selection } = parsed;
  if (selection !== undefined) {
    const record = selection.read === undefined ? {} : { read: selection.read };
    if ('queue' in selection) {
      const queue = selection.queue as QueueReading | undefined;
      if (finished(queue)) return { queue, ...record };
    } else {
      const input = selection.input as SelectInput | undefined;
      if (input?.ground !== undefined) return { input, ...record };
    }
  }
  throw new OperatorError(`the reading this shard was handed, ${file}, is not a reading this build writes (version ${String(version)})`);
}

/** Full IDs let the shard compare the merge inputs without opening either object. */
export async function queueIdentity(file: string, request: SuiteRequest, suite: string | null): Promise<QueueIdentity> {
  const { root, since: base, ranAt: tested } = request;
  if (!commitId(base) || !commitId(tested)) {
    throw new OperatorError(`the merge queue reading ${file} needs full Git commit IDs for the base and tested commit`);
  }
  const head = await headOf(root);
  if (head === undefined) throw new OperatorError(`the merge queue reading ${file} needs a checkout with a readable HEAD`);
  return { head, suite, base, tested };
}

export async function queueAnswer(
  file: string,
  request: SuiteRequest,
  { queue, read }: Extract<HandedReading, { queue: QueueReading }>,
): Promise<SuiteReading> {
  const suite = request.suite ?? (await namedSuite(request.root)).name ?? null;
  const actual = await queueIdentity(file, request, suite);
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
  return read === undefined ? answer : { ...answer, read };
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
