/**
 * The attempts of a case out of Jest's assertion result. Beside the reporter
 * and not in it: `jest-reporter.ts` is a published entry, and this is not
 * part of what it publishes.
 */

import { observedAttempt, type ObservedAttempt } from './attempts-record.js';

/** The fields of a Jest assertion result that count its attempts. */
export interface JestAttempts {
  /** A limit and a failure are both `failed`. */
  readonly status: string;
  readonly invocations?: number;
  readonly failureMessages?: readonly string[] | null;
  /** The errors themselves, as Jest serialised them, beside their messages. */
  readonly failureDetails?: readonly unknown[];
  /** Filled only under `logErrorsBeforeRetry`, one entry per error. */
  readonly retryReasons?: readonly string[];
  /**
   * The assertions that passed, of the last invocation, on one expect for the
   * whole file: read only when it passed, so a failed one is absent rather than
   * short, and never for a case declared concurrent, whose count the cases run
   * beside it share.
   */
  readonly numPassingAsserts?: number;
  /** A `test.failing` case, which passes when an assertion fails, so its count is not read. */
  readonly failing?: boolean;
}

/**
 * Jest counts a case's `invocations` and reports the last one. An earlier one
 * failed, because Jest retries nothing else, and it timed none of them apart:
 * `duration` is the last invocation's. An earlier one's message is kept when
 * `retryReasons` holds one to an attempt. A `concurrent` case, which the setup
 * names since Jest's result does not, has its count left unread.
 */
export function jestAttempts(test: JestAttempts, concurrent: boolean): readonly ObservedAttempt[] | undefined {
  const count = test.invocations;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1) return undefined;
  const reasons = test.retryReasons?.length === count - 1 ? test.retryReasons : [];
  return [
    ...Array.from({ length: count - 1 }, (_, at) => observedAttempt(at + 1, 'failed', reasons[at])),
    named(observedAttempt(count, test.status, test.failureMessages?.[0], undefined, test.status === 'passed' && test.failing !== true && !concurrent ? test.numPassingAsserts : undefined), test.failureDetails?.[0]),
  ];
}

/** `attempt` with the name of the error it stopped on: an expect's `JestAssertionError` keeps the name `Error`, so the result its matcher left names it. */
function named(attempt: ObservedAttempt, detail: unknown): ObservedAttempt {
  if (typeof detail !== 'object' || detail === null) return attempt;
  const error = 'matcherResult' in detail ? 'JestAssertionError' : 'name' in detail && typeof detail.name === 'string' && detail.name !== '' ? detail.name : undefined;
  return error === undefined ? attempt : { ...attempt, error };
}
