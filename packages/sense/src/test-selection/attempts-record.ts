/**
 * How each attempt of a case ended, as its runner said: what the case index's
 * fold of them — `stopped`, `duration`, `limit` — loses. One row per attempt,
 * a case run once included; a case was retried when it has an attempt past
 * its first. This module names the rows in realm; the addon lays them into
 * the section and reads it back (`attempts-kept.ts`). No selection reads it;
 * the digest of the whole record file covers it.
 */

import { fileURLToPath } from 'node:url';
import { isVendorPath, parseStackFrames } from '@variance-authority/core/attribute';
import { AMBIENT, caseIds, caseKey, type CaseCoordinate } from './cases.js';
import { META_KEY } from './meta-key.js';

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
  /** The name of the error a failed attempt stopped on, as its runner serialised it: `AssertionError` for a failed `expect` under Vitest. */
  readonly error?: string;
  /**
   * How many `expect` assertions the attempt ran, as its runner counted
   * them: `0` is an attempt that ran none, and absent is one nobody counted,
   * never zero. Vitest and Rstest count each attempt, failed soft assertions
   * and what its finish and failure callbacks assert included, under the setup
   * this seam installs, but not a concurrent case's, nor under Rstest one that
   * took its context's `expect`, whose count is not the attempt's own; Jest
   * counts the assertions that passed, of the last attempt alone and only when
   * it passed, and not a concurrent case's, which shares one count with the
   * cases run beside it.
   */
  readonly assertions?: number;
}

/** One attempt as a producer hands it over, before the run has named the case. */
export interface ObservedAttempt {
  readonly attempt: number;
  readonly ended: string;
  readonly duration?: number;
  readonly message?: string;
  /** The name of the error it failed with, where the runner serialised one apart from its message. */
  readonly error?: string;
  /** The failure's stack, for {@link frameIn} to find the checkout's frame in. */
  readonly stack?: string;
  /** How many assertions the attempt ran, where its runner counted them. */
  readonly assertions?: number;
}

/** A failure as a runner serialises it. Jest hands one string, message and stack together. */
export type Failure = string | { readonly message?: unknown; readonly stack?: unknown; readonly name?: unknown } | null | undefined;

/** The largest count the native section lays: it keeps a count in 32 bits. */
const MOST = 0xffff_ffff;

/** One attempt out of a runner's report: what the report leaves out of it stays absent. */
export function observedAttempt(attempt: number, ended: string, failure?: Failure, duration?: unknown, assertions?: unknown): ObservedAttempt {
  const text = (value: unknown): string | undefined => (typeof value === 'string' && value !== '' ? value : undefined);
  const stack = typeof failure === 'string' ? failure : text(failure?.stack);
  const lines = typeof failure === 'string' ? failure.split('\n') : [];
  const message = typeof failure === 'string'
    ? text(lines.slice(0, lines.findIndex((line) => parseStackFrames(line).length > 0) >>> 0).join('\n'))
    : text(failure?.message);
  const error = typeof failure === 'string' ? undefined : text(failure?.name);
  return {
    attempt,
    ended,
    ...(typeof duration === 'number' && Number.isFinite(duration) && duration >= 0 ? { duration: Math.round(duration) } : {}),
    ...(message === undefined ? {} : { message }),
    ...(error === undefined ? {} : { error }),
    ...(stack === undefined ? {} : { stack }),
    ...(Number.isInteger(assertions) && (assertions as number) >= 0 && (assertions as number) <= MOST ? { assertions: assertions as number } : {}),
  };
}

/**
 * Each attempt's assertion count, as the seam left them on a case's `meta`
 * in the order its tries ran: an empty slot is a try nobody counted. None when
 * the tries counted are not the attempts the runner reported, one to one.
 */
export function countsLeft(meta: object | undefined, attempts: number): readonly unknown[] | undefined {
  const left = ((meta as Record<string, unknown> | undefined)?.[META_KEY] as { readonly assertions?: unknown } | undefined)
    ?.assertions;
  return Array.isArray(left) && left.length === attempts ? left : undefined;
}

/**
 * Whether the attempts of one case, in attempt order, ended in more than one
 * way. An attempt with no row ended without a word, a worker that died under
 * it, which is not the way its neighbour ended.
 */
export function endedDifferently(attempts: readonly Pick<RecordedAttempt, 'attempt' | 'ended'>[]): boolean {
  return new Set(attempts.map((one) => one.ended)).size > 1 || attempts.length < (attempts.at(-1)?.attempt ?? 0);
}

/** Enough to name a failure without carrying the diff of two large values. */
const MESSAGE = 500;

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
  const { attempt, ended, duration, error, assertions } = observed;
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
    ...(error === undefined ? {} : { error }),
    ...(assertions === undefined ? {} : { assertions }),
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
  return kept.flatMap((observed) =>
    observed.attempts!.map((attempt) => recordedAttempt(ids.get(caseKey(observed))!, attempt, root)));
}
