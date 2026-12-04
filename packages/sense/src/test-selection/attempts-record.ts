/**
 * How each attempt of a case ended, as its runner said: what the case index's
 * fold of them — `stopped`, `duration`, `limit` — loses. One row per attempt
 * the runner reported, the one attempt of a case it ran once included, as an
 * Eyes journal is. A case was retried when it has an attempt past its first,
 * never because it has rows. Absent, attempts were not kept; empty, the
 * runner reported none. Two rows for one attempt of one
 * case, as two shards that both ran it hand over, are one: the row whose JSON
 * text sorts first by code unit.
 *
 * The section lays a case's attempts at its row in the record's case index,
 * as the last-run layer names a case by its row, so no row repeats the case's
 * id, and stores the text compressed as a column run is. Everything after
 * recording reads and lays it in the addon (`attempts-kept.ts`), where a
 * section read against an index of another length, or of a layout before it,
 * reads as not kept.
 *
 * No selection reads it and no digest a selection compares takes it in; the
 * digest of the whole record file covers it as it covers every section.
 */

import { fileURLToPath } from 'node:url';
import { isVendorPath, parseStackFrames } from '@variance-authority/core/attribute';
import { AMBIENT, caseIds, caseKey, type CaseCoordinate } from './cases.js';
import { compress, TEXT } from './column-codec.js';
import { LAYOUT } from './record-layout.js';
import { orderedByAttempt } from './eyes-record.js';

/** How one attempt of one case ended. */
export interface RecordedAttempt {
  /** The case, by the id the record's case index gives it. */
  readonly case: string;
  /** Which run of the case this is, counted from 1. A retry is attempt 2. */
  readonly attempt: number;
  /**
   * How it ended, never what the case's body did. Vitest and Playwright report
   * every attempt, and the word is theirs. Jest and Rstest report the last one
   * and count the others: the last is the runner's word, and each earlier one
   * is `failed` by derivation, because neither retries anything else. A limit
   * that stopped an attempt is `timedOut` only from a runner that tells it
   * from a failure.
   */
  readonly ended: string;
  /** How long the attempt ran, in milliseconds; absent, nobody timed it. */
  readonly duration?: number;
  /** What an attempt that did not pass failed with, cut at {@link MESSAGE} characters. */
  readonly message?: string;
  /** The nearest frame of that failure inside the checkout, as `path:line` from its root. */
  readonly frame?: string;
}

/** One attempt as a producer hands it over, before the run has named the case. */
export interface ObservedAttempt {
  readonly attempt: number;
  readonly ended: string;
  readonly duration?: number;
  readonly message?: string;
  /** The failure's stack, for {@link frameIn} to find the checkout's frame in. */
  readonly stack?: string;
}

/** A failure as a runner serialises it. Jest hands one string, message and stack together. */
export type Failure = string | { readonly message?: unknown; readonly stack?: unknown } | null | undefined;

/** One attempt out of a runner's report: what the report leaves out of it stays absent. */
export function observedAttempt(attempt: number, ended: string, failure?: Failure, duration?: unknown): ObservedAttempt {
  const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
  const stack = typeof failure === 'string' ? failure : text(failure?.stack);
  const lines = typeof failure === 'string' ? failure.split('\n') : [];
  const message = typeof failure === 'string'
    ? text(lines.slice(0, lines.findIndex((line) => parseStackFrames(line).length > 0) >>> 0).join('\n'))
    : text(failure?.message);
  return {
    attempt,
    ended,
    ...(typeof duration === 'number' && Number.isFinite(duration) && duration >= 0 ? { duration: Math.round(duration) } : {}),
    ...(message === undefined ? {} : { message }),
    ...(stack === undefined ? {} : { stack }),
  };
}

/**
 * Whether the attempts of one case, in attempt order, ended in more than one
 * way. An attempt with no row ended without a word, a worker that died under
 * it, which is not the way its neighbour ended.
 */
export function endedDifferently(attempts: readonly Pick<RecordedAttempt, 'attempt' | 'ended'>[]): boolean {
  return new Set(attempts.map((one) => one.ended)).size > 1 || attempts.length < (attempts.at(-1)?.attempt ?? 0);
}

/** One attempt as the section lays it, at its case's row. */
type Laid = Omit<RecordedAttempt, 'case'>;

interface Section {
  readonly version: 2;
  /** Each case of the index, in its row order: its attempts, or `null` when the runner reported none. */
  readonly cases: readonly (readonly Laid[] | null)[];
}

/** Enough to name a failure without carrying the diff of two large values. */
const MESSAGE = 500;

/**
 * The section bytes for `attempts`, each laid at its case's row among `cases`,
 * the ids of the record's case index in row order. An attempt of a case the
 * index does not hold is refused.
 */
export function encodeRecordedAttempts(attempts: readonly RecordedAttempt[], cases: readonly string[]): Uint8Array {
  const rows = new Map(cases.map((id, row) => [id, row]));
  const laid: (Laid[] | null)[] = cases.map(() => null);
  for (const { case: id, ...attempt } of orderedAttempts(attempts)) {
    const row = rows.get(id);
    if (row === undefined) throw new Error(`an attempt names a case the index does not hold: ${id}`);
    (laid[row] ??= []).push(attempt);
  }
  const section: Section = { version: 2, cases: laid };
  const text = Buffer.from(`${JSON.stringify(section)}\n`);
  // The reader refuses a section past the layout's bound as damage; one that large was never attempts.
  if (text.length > (cases.length + 1) * LAYOUT.cases.attemptText) throw new Error(`the attempts of ${cases.length} cases take ${text.length} bytes, past what the record keeps`);
  return compress(text, TEXT);
}

/**
 * The first frame of `stack` inside the checkout at `root` that is neither a
 * dependency's nor the seam's own, as `path:line` from the root — the line a
 * reader opens. `undefined` when the stack names no such frame.
 */
export function frameIn(stack: string | undefined, root: string | undefined): string | undefined {
  if (stack === undefined || root === undefined) return undefined;
  const prefix = `${root.replaceAll('\\', '/').replace(/\/$/u, '')}/`;
  for (const frame of parseStackFrames(stack)) {
    const path = onDisk(frame.url).replaceAll('\\', '/');
    const inside = path.startsWith(prefix) ? path.slice(prefix.length) : undefined;
    // The seam's own wrapper around a case is written under `.variance-authority/`: nobody opens it.
    if (inside === undefined || isVendorPath(`/${inside}`) || inside.split('/').includes('.variance-authority')) continue;
    return `${inside}:${frame.line}`;
  }
  return undefined;
}

/** A frame's file as the disk spells it: a `file:` URL escapes what a path does not, a space among them. */
function onDisk(url: string): string {
  if (!url.startsWith('file://')) return url;
  try {
    return fileURLToPath(url);
  } catch {
    return url;
  }
}

/** One attempt as the record keeps it: its message without colour and cut, its stack as the checkout's frame. */
export function recordedAttempt(caseId: string, observed: ObservedAttempt, root: string | undefined): RecordedAttempt {
  const { attempt, ended, duration } = observed;
  // A runner colours an assertion's message for a terminal.
  // eslint-disable-next-line no-control-regex
  const message = observed.message?.replace(/\u001b\[[0-9;]*m/gu, '').trimEnd().slice(0, MESSAGE);
  const frame = frameIn(observed.stack, root);
  return {
    case: caseId,
    attempt,
    ended,
    ...(duration === undefined ? {} : { duration }),
    ...(message === undefined || message === '' ? {} : { message }),
    ...(frame === undefined ? {} : { frame }),
  };
}

/**
 * The attempts of a run's cases as the record keeps them, each joined to its
 * case by the id the run's index gives it: every attempt the runner reported,
 * the one attempt of a case it ran once included.
 *
 * A case whose `attempts` is present was observed attempt by attempt.
 * `undefined` when no case was: the run kept no attempts.
 */
export function attemptsOfCases(
  cases: readonly (CaseCoordinate & { readonly attempts?: readonly ObservedAttempt[] })[],
  root: string | undefined,
): readonly RecordedAttempt[] | undefined {
  const named = cases.filter((observed) => observed.name !== AMBIENT && observed.id !== AMBIENT);
  const kept = named.filter((observed) => observed.attempts !== undefined);
  if (kept.length === 0) return undefined;
  const ids = caseIds(named);
  return orderedAttempts(kept.flatMap((observed) =>
    observed.attempts!.map((attempt) => recordedAttempt(ids.get(caseKey(observed))!, attempt, root))));
}

/** `rows` in case and then attempt order, as the section keeps them. */
export function orderedAttempts(rows: readonly RecordedAttempt[]): readonly RecordedAttempt[] {
  return orderedByAttempt(rows, (row) => JSON.stringify(row));
}
