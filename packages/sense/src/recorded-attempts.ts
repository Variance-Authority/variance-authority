/**
 * The recorded cases whose attempts ended differently, as their runner said
 * each attempt ended.
 *
 * Read from what a recorded run published, the way `recordedDurations` reads
 * what each case cost: the nearest layer holding a record answers, for each
 * suite the root config declares. A runner that retries a case reports its
 * last attempt as the case's outcome, so a case that failed and then passed
 * reads as passed everywhere else; the attempts beside the case index
 * (`test-selection/attempts-record.ts`) are what tell the two apart. Nothing
 * here runs a test or retries one, and it speaks of one recorded run.
 *
 * A record whose run kept no attempts is answered as that, never as a run in
 * which no case was retried.
 */

// compass: variance-authority.reach

import { existsSync, readFileSync } from 'node:fs';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { decodeRecordedAttempts, endedDifferently, retriedAttempts, type RecordedAttempt } from './test-selection/attempts-record.js';
import { caseSectionsOf, keepsCases } from './test-selection/case-record.js';
import { askCoverageFile } from './test-selection/coverage-file.js';
import { decodeExecutionTests } from './test-selection/execution-format.js';
import { nearestRecord, type RecordOrigin } from './test-selection/record-location.js';
import { declaredSuites } from './test-selection/suites.js';
import { takenAt } from './recorded-durations.js';

/** One retried case, the file that declares it, and how each of its attempts ended, first attempt first. */
export interface RetriedCase {
  readonly file: string;
  /** The declaration path inside the file, as the case index names it. */
  readonly name: string;
  /** The milliseconds its runner allowed one attempt; absent where no limit was recorded. */
  readonly limit?: number;
  readonly attempts: readonly Omit<RecordedAttempt, 'case'>[];
}

/** One suite's retried cases, or why its record does not say. */
export type RecordedAttempts = { readonly suite?: string; readonly recording: string; readonly origin: RecordOrigin } & (
  | {
      /** The commit the record was taken at; absent where it names none. */
      readonly commit?: string;
      /** When the record's latest run landed, as ISO 8601; absent where no runs record beside it stands at this commit. */
      readonly landed?: string;
      /** The cases whose attempts ended differently, one that left no row included, in path and then name order, at most the limit asked for. */
      readonly differed: readonly RetriedCase[];
      /** Every case whose attempts ended differently. */
      readonly differing: number;
      /** Every case the runner reported more than one attempt of, however they ended. */
      readonly retried: number;
      /** Every case the record holds: a case it lacks, or one its runner could not name apart, has no attempts to count. */
      readonly cases: number;
    }
  /** The record holds cases and no attempts: a build older than them wrote it, its runner reports none, a shard kept none, or its run carried cases from a record that kept none. */
  | { readonly commit?: string; readonly landed?: string; readonly unkept: true }
  | { readonly unread: string }
);

/**
 * For each suite the root config declares, or the one record of a repository
 * that declares none: the `limit` cases its latest recording says ended
 * differently from one attempt to the next, with every attempt of each.
 */
export function recordedAttempts(root: string, limit: number): readonly RecordedAttempts[] {
  const suites = declaredSuites(root)?.map((suite) => suite.name) ?? [undefined];
  return suites.map((suite) => {
    const { file: recording, origin } = nearestRecord(root, { suite });
    const read = { ...(suite === undefined ? {} : { suite }), recording, origin };
    if (!existsSync(recording)) return { ...read, unread: 'nothing is recorded there' };
    if (!keepsCases(recording)) return { ...read, unread: 'no run kept its cases there' };
    try {
      const record = readFileSync(recording);
      const tests = decodeExecutionTests(record);
      const taken = takenAt(recording, askCoverageFile(recording, (view) => view.commit));
      const retried = retriedAmong(record, tests);
      if (retried === undefined) return { ...read, ...taken, unkept: true };
      const differed = retried.filter(({ attempts }) => endedDifferently(attempts));
      return { ...read, ...taken, differed: differed.slice(0, limit), differing: differed.length, retried: retried.length, cases: tests.length };
    } catch (error) {
      return { ...read, unread: error instanceof Error ? error.message : String(error) };
    }
  });
}

/**
 * Every case the record in `record` reports more than one attempt of, with
 * each attempt, read the way `recordedAttempts` reads a record on disk;
 * `undefined` where the record kept no attempts. A record whose attempts name
 * a case it does not hold is refused, not guessed at.
 */
export function retriedIn(record: Uint8Array): readonly RetriedCase[] | undefined {
  return retriedAmong(record, decodeExecutionTests(record));
}

/**
 * How the case `name` declared in `file` ended in the run `record` holds:
 * how each attempt ended, as its runner said, the one attempt of a case it ran
 * once included, and an attempt that left no row `unreported`. `attempts` is
 * absent where the record kept none of this case: it kept no attempts at all,
 * or its runner reported none for the case. The case index's `stopped` is not
 * that end: it says the body was cut short, which a case expected to fail
 * passes with. The whole answer is absent where the record holds no such case.
 */
export function recordedEnds(record: Uint8Array, file: string, name: string): { readonly attempts?: readonly string[] } | undefined {
  const tests = decodeExecutionTests(record);
  if (!tests.some((test) => test.file === file && test.name === name)) return undefined;
  const rows = attemptsAmong(record, tests, (all) => all)?.find((one) => one.file === file && one.name === name)?.attempts;
  if (rows === undefined) return {};
  const last = rows.at(-1)?.attempt ?? 0;
  return { attempts: Array.from({ length: last }, (_, at) => rows.find((row) => row.attempt === at + 1)?.ended ?? 'unreported') };
}

/**
 * `retriedIn`, with the record's cases already decoded by a caller that counts
 * them too. The section keeps the one end of a case run once, so a case is
 * retried by an attempt past its first, never by having rows.
 */
function retriedAmong(record: Uint8Array, tests: ReturnType<typeof decodeExecutionTests>): readonly RetriedCase[] | undefined {
  return attemptsAmong(record, tests, retriedAttempts);
}

/** The cases `kept` leaves of the record's attempt rows, each with its attempts; `undefined` where the record kept none. */
function attemptsAmong(
  record: Uint8Array,
  tests: ReturnType<typeof decodeExecutionTests>,
  kept: (rows: readonly RecordedAttempt[]) => readonly RecordedAttempt[],
): readonly RetriedCase[] | undefined {
  const { attempts } = caseSectionsOf(record);
  if (attempts === undefined) return undefined;
  return retriedCases(kept(decodeRecordedAttempts(attempts)), new Map(tests.map((test) => [test.id, test])));
}

/** `rows` as one entry per case, in code-unit order of path and then of name; the section orders a case's attempts. */
function retriedCases(
  rows: readonly RecordedAttempt[],
  cases: ReadonlyMap<string, { readonly file: string; readonly name: string; readonly limit?: number }>,
): RetriedCase[] {
  const held = new Map<string, Omit<RecordedAttempt, 'case'>[]>();
  for (const { case: id, ...attempt } of rows) held.set(id, [...(held.get(id) ?? []), attempt]);
  return [...held]
    .map(([id, attempts]) => {
      const named = cases.get(id);
      if (named === undefined) throw new Error(`an attempt names a case the record does not hold: ${id}`);
      return { file: named.file, name: named.name, ...(named.limit === undefined ? {} : { limit: named.limit }), attempts };
    })
    .sort((left, right) => codeUnitOrder(left.file, right.file) || codeUnitOrder(left.name, right.name));
}
