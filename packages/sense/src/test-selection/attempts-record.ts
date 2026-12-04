/**
 * How each attempt of a case ended, as its runner said: what the case index's
 * fold of them — `stopped`, `duration`, `limit` — loses. One row per attempt
 * the runner reported, the one attempt of a case it ran once included, joined
 * to its case by the index's id, as an Eyes journal is. A case was retried
 * when it has an attempt past its first ({@link retriedAttempts}), never
 * because it has rows. Absent, attempts were not kept; empty, the runner
 * reported none. Two rows for one attempt of one case, as two shards that
 * both ran it hand over, are one: the row whose JSON text sorts first by code unit.
 *
 * No selection reads it and no digest a selection compares takes it in; the
 * digest of the whole record file covers it as it covers every section.
 */

import { fileURLToPath } from 'node:url';
import { isVendorPath, parseStackFrames } from '@variance-authority/core/attribute';
import { AMBIENT, caseIds, caseKey, type CaseCoordinate } from './cases.js';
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

interface Section {
  readonly version: 1;
  readonly attempts: readonly RecordedAttempt[];
}

/** Enough to name a failure without carrying the diff of two large values. */
const MESSAGE = 500;

/** The section bytes for `attempts`, in case and then attempt order, each attempt once. */
export function encodeRecordedAttempts(attempts: readonly RecordedAttempt[]): Uint8Array {
  const section: Section = { version: 1, attempts: orderedAttempts(attempts) };
  return Buffer.from(`${JSON.stringify(section)}\n`);
}

/** What an attempts section holds, refusing a section that is not one. */
export function decodeRecordedAttempts(bytes: Uint8Array): readonly RecordedAttempt[] {
  let section: unknown;
  try {
    section = JSON.parse(Buffer.from(bytes).toString('utf8'));
  } catch {
    throw new Error('the record\'s attempts section is not JSON');
  }
  const candidate = section as Partial<Section> | null;
  if (typeof candidate !== 'object' || candidate === null || candidate.version !== 1 || !Array.isArray(candidate.attempts)) {
    throw new Error('the record\'s attempts section is not version 1');
  }
  for (const row of candidate.attempts) checked(row);
  return orderedAttempts(candidate.attempts);
}

/**
 * What an attempts section holds, or `undefined` when attempts were not kept:
 * the record has no section, or this build cannot read the one it has. An
 * empty answer is a different one — attempts were kept, and the runner
 * reported none.
 */
export function readableAttempts(bytes: Uint8Array | undefined): readonly RecordedAttempt[] | undefined {
  if (bytes === undefined) return undefined;
  try {
    return decodeRecordedAttempts(bytes);
  } catch {
    return undefined;
  }
}

/**
 * The attempts section once a run's attempts are laid over the record's.
 *
 * A case in `ran` has its attempts replaced by the run's, and by none when the
 * run reported none of it; a case `cases` no longer holds loses its own; every
 * other keeps what it had. A fresh attempt whose case is not in `cases` is
 * refused.
 *
 * The section says of every case the record holds that its attempts were
 * kept, so it is written only when they were: the run kept attempts, and the
 * cases it did not run come from a record that kept them. `undefined`
 * otherwise, which reads as not kept: a section over a case nobody kept the
 * attempts of would say its runner reported none.
 */
export function layAttempts(
  previous: Uint8Array | undefined,
  fresh: readonly RecordedAttempt[] | undefined,
  cases: () => readonly string[],
  ran: readonly string[],
): Uint8Array | undefined {
  if (fresh === undefined) return undefined;
  const prior = readableAttempts(previous);
  const held = new Set(cases());
  for (const row of fresh) {
    if (!held.has(row.case)) throw new Error(`an attempt names a case the run did not record: ${row.case}`);
  }
  const replaced = new Set(ran);
  if (prior === undefined && [...held].some((id) => !replaced.has(id))) return undefined;
  return encodeRecordedAttempts([
    ...(prior?.filter((row) => held.has(row.case) && !replaced.has(row.case)) ?? []),
    ...fresh.filter((row) => replaced.has(row.case)),
  ]);
}

/** What one shard of a landing says of attempts. */
export interface ShardAttempts {
  /** The attempts its seam kept; absent, it kept none. */
  readonly kept: readonly RecordedAttempt[] | undefined;
  /** The cases its index holds: the ones it ran, and any its seed carried. */
  readonly cases: readonly { readonly id: string; readonly file: string }[];
  /** The test files it was handed, whose cases are the ones it ran. */
  readonly files: readonly { readonly file: string }[];
}

/**
 * The attempts section once a landing's shards are laid over the record's:
 * {@link layAttempts} of the shards as the one run they are, so the record's
 * cases are carried only when no shard ran them. `cases` are the ones the
 * landed index holds. A later shard's attempts of a case replace an earlier
 * one's. A shard that ran cases and kept no attempts leaves the whole landing
 * with none; one that ran no case had none to keep.
 */
export function landAttempts(previous: Uint8Array | undefined, shards: readonly ShardAttempts[], cases: readonly string[]): Uint8Array | undefined {
  const held = new Set(cases);
  const ran = new Set<string>();
  let rows: readonly RecordedAttempt[] | undefined = [];
  for (const shard of shards) {
    const files = new Set(shard.files.map((test) => test.file));
    const own = new Set(shard.cases.flatMap((test) => (files.has(test.file) ? [test.id] : [])));
    if (own.size === 0) continue;
    for (const id of own) ran.add(id);
    const kept = shard.kept?.filter((row) => own.has(row.case) && held.has(row.case));
    rows = rows === undefined || kept === undefined ? undefined : [...rows.filter((row) => !own.has(row.case)), ...kept];
  }
  return layAttempts(previous, rows, () => cases, [...ran]);
}

/**
 * The rows of every case with an attempt past its first, in case and attempt
 * order. An attempt that never settled has no row, so a case whose only row is
 * attempt 2 is kept: its first attempt ended without a word.
 */
export function retriedAttempts(attempts: readonly RecordedAttempt[]): readonly RecordedAttempt[] {
  const most = new Map<string, number>();
  for (const row of attempts) most.set(row.case, Math.max(most.get(row.case) ?? 0, row.attempt));
  return orderedAttempts(attempts.filter((row) => most.get(row.case)! > 1));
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

function checked(row: unknown): void {
  const candidate = row as Partial<RecordedAttempt> | null;
  if (typeof candidate !== 'object' || candidate === null || typeof candidate.case !== 'string' || candidate.case === '' ||
    !Number.isInteger(candidate.attempt) || candidate.attempt! < 1 || typeof candidate.ended !== 'string') {
    throw new Error('the record\'s attempts section holds a row that names no case, attempt and ending');
  }
}
