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
 * here runs a test or retries one. Attempts speak of one recorded run; the
 * readings the record keeps of a case run again over the same code
 * (`test-selection/case-readings.ts`) speak of the runs before it, so a case
 * that threw in one run and passed when the run was repeated is listed too.
 *
 * A record whose run kept no attempts is answered as that, never as a run in
 * which no case was retried.
 */

// compass: variance-authority.reach

import { existsSync, readFileSync } from 'node:fs';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { endedDifferently, type RecordedAttempt } from './test-selection/attempts-record.js';
import { keptAttemptsOf, retriedRows } from './test-selection/attempts-kept.js';
import { caseSectionsOf, keepsCases } from './test-selection/case-record.js';
import { newestRegions, ranBothWays, readingsOf } from './test-selection/case-readings.js';
import { compareOutcomes, type OutcomeComparison } from './story/outcomes.js';
import { askCoverageFile } from './test-selection/coverage-file.js';
import { decodeExecutionTests } from './test-selection/execution-format.js';
import type { RecordOrigin } from './test-selection/nearest-record.js';
import { recordRead } from './test-selection/local-view-read.js';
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
  /**
   * Its attempts that passed against those that threw, as the record keeps
   * each attempt's reading; absent where it keeps no reading of both ends —
   * a producer that cannot tell attempts apart, or a record written before
   * attempts were read.
   */
  readonly compared?: OutcomeComparison;
}

/** A case whose runs over the same code, as the record keeps them, passed and threw, and how many runs read each end. */
export interface RanBothWays {
  readonly file: string;
  readonly name: string;
  readonly passed: number;
  readonly threw: number;
}

/**
 * The cases whose kept runs over the same code ended both ways, a case whose
 * attempts ended differently left to its attempts; absent where the record
 * keeps no readings, which says nothing of whether a case ran again.
 */
interface RunsEnded {
  /** In path and then name order, at most the limit asked for. */
  readonly ranBothWays?: readonly RanBothWays[];
  /** Every such case. */
  readonly ranBothWaysTotal?: number;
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
    } & RunsEnded
  /** The record holds cases and no attempts: a build older than them wrote it, its runner reports none, a shard kept none, or its run carried cases from a record that kept none. */
  | ({ readonly commit?: string; readonly landed?: string; readonly unkept: true } & RunsEnded)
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
    const { file: recording, origin } = recordRead(root, { suite });
    const read = { ...(suite === undefined ? {} : { suite }), recording, origin };
    if (!existsSync(recording)) return { ...read, unread: 'nothing is recorded there' };
    if (!keepsCases(recording)) return { ...read, unread: 'no run kept its cases there' };
    try {
      const record = readFileSync(recording);
      const tests = decodeExecutionTests(record);
      const taken = takenAt(recording, askCoverageFile(recording, (view) => view.commit));
      const held = heldRetried(record, tests);
      const retried = held?.map(({ retried }) => retried);
      const differing = held?.filter(({ retried }) => endedDifferently(retried.attempts)) ?? [];
      const compared = comparedIn(record);
      // Only the cases shown by their attempts are left out of the runs: one the limit cut is listed there.
      const shown = differing.slice(0, limit);
      const ran = ranBothWaysAmong(record, tests, shown.map(({ id }) => id), limit) ?? {};
      if (retried === undefined) return { ...read, ...taken, unkept: true, ...ran };
      return { ...read, ...taken, differed: shown.map(({ id, retried }) => compared(id, retried)), differing: differing.length, retried: retried.length, cases: tests.length, ...ran };
    } catch (error) {
      return { ...read, unread: error instanceof Error ? error.message : String(error) };
    }
  });
}

/**
 * Every case the record in `record` reports more than one attempt of, with
 * each attempt, read the way `recordedAttempts` reads a record on disk;
 * `undefined` where the record kept no attempts — a section of a layout this
 * build does not read, or one laid over another case index, included.
 */
export function retriedIn(record: Uint8Array): readonly RetriedCase[] | undefined {
  return retriedAmong(record, decodeExecutionTests(record));
}

/**
 * The end `recordedEnds` gives an attempt that left no row: its runner retried
 * it, so it did not pass, and said nothing more of it. Never a word a runner says.
 */
export const UNREPORTED = 'unreported';

/** Whether an attempt's end is a failure its runner reported: `failed`, or `timedOut`. A skip, a stop (`interrupted`) and {@link UNREPORTED} are not. */
export function failedAttempt(ended: string): boolean {
  return ended === 'failed' || ended === 'timedOut';
}

/**
 * Whether a run failed a case, from its last attempt where the run kept one, or
 * from whether its body stopped where the run kept none; undefined when the
 * record does not say. `kept` is whether the run kept attempts at all: a case
 * without one in a run that did is one its runner's report did not answer for.
 */
export function failedCase(attempt: { readonly ended: string } | undefined, kept: boolean, stopped: boolean | undefined): boolean | undefined {
  if (attempt === undefined) return stopped === true || (kept ? undefined : stopped);
  return failedAttempt(attempt.ended) || (attempt.ended === 'passed' ? false : undefined);
}

/** Whether an attempt's end tells against a pin: neither a pass nor a skip, so a reported failure, a stop (`interrupted`) or {@link UNREPORTED}. */
export function unpassedAttempt(ended: string): boolean {
  return ended !== 'passed' && ended !== 'skipped';
}

/** {@link recordedEnds}'s answer. */
export interface RecordedEnds {
  /** The case's id in this record. */
  readonly id: string;
  /** Each attempt's end, first first; absent where the record kept none of this case. */
  readonly attempts?: readonly string[];
  /** The modules the case's newest run entered, in code-unit order; absent where the record keeps no case index to read them from. */
  readonly files?: readonly string[];
}

/**
 * How the case `name` declared in `file` ended in the run `record` holds:
 * how each attempt ended, as its runner said, the one attempt of a case it ran
 * once included, and an attempt that left no row {@link UNREPORTED}, which
 * stands only before a later attempt, so its runner retried it. `attempts` is
 * absent where the record kept none of this case: it kept no attempts at all,
 * or its runner reported none for the case. The case index's `stopped` is not
 * that end: it says the body was cut short, which a case expected to fail
 * passes with. `files` are the modules the newest run of the case entered,
 * the texts its ends were reached over. The whole answer is absent where the
 * record holds no such case.
 */
export function recordedEnds(record: Uint8Array, file: string, name: string): RecordedEnds | undefined {
  const held = decodeExecutionTests(record).find((test) => test.file === file && test.name === name);
  if (held === undefined) return undefined;
  const { attempts, index } = caseSectionsOf(record);
  const regions = index === undefined ? undefined : newestRegions(index, held.id);
  const files = regions === undefined ? {} : { files: [...new Set(regions.map(([module]) => module))].sort(codeUnitOrder) };
  const rows = keptAttemptsOf(attempts, index, [held.id]);
  if (rows === undefined || rows.length === 0) return { id: held.id, ...files };
  const last = rows.at(-1)!.attempt;
  return { id: held.id, attempts: Array.from({ length: last }, (_, at) => rows.find((row) => row.attempt === at + 1)?.ended ?? UNREPORTED), ...files };
}

/**
 * `retriedIn`, with the record's cases already decoded by a caller that counts
 * them too, in code-unit order of path and then of name. The section keeps the
 * one end of a case run once, so a case is retried by an attempt past its
 * first, never by having rows.
 */
function retriedAmong(record: Uint8Array, tests: ReturnType<typeof decodeExecutionTests>): readonly RetriedCase[] | undefined {
  return heldRetried(record, tests)?.map(({ retried }) => retried);
}

/** {@link retriedAmong}, each case beside the id the index holds it under. */
function heldRetried(record: Uint8Array, tests: ReturnType<typeof decodeExecutionTests>): readonly { readonly id: string; readonly retried: RetriedCase }[] | undefined {
  const { attempts, index } = caseSectionsOf(record);
  return retriedRows(attempts, index)
    ?.map(({ row, attempts }) => {
      const named = tests[row]!; // the section reads against this index, so it names no other row
      return { id: named.id, retried: { file: named.file, name: named.name, ...(named.limit === undefined ? {} : { limit: named.limit }), attempts } };
    })
    .sort(({ retried: left }, { retried: right }) => codeUnitOrder(left.file, right.file) || codeUnitOrder(left.name, right.name));
}

/** A retried case, by its id, with its attempts compared where `record` keeps a reading of each. */
function comparedIn(record: Uint8Array): (id: string, retried: RetriedCase) => RetriedCase {
  const { index, readings } = caseSectionsOf(record);
  return (id, retried) => {
    const read = readings === undefined || index === undefined ? undefined : readingsOf(readings, index, id);
    const compared = read === undefined ? undefined : compareOutcomes({ file: retried.file, name: retried.name, readings: read });
    return compared === undefined ? retried : { ...retried, compared };
  };
}

/**
 * The first `limit` cases, in code-unit order of id, that the readings in
 * `record` hold both a passing and a throwing run of, apart from the ids
 * `listed` names, shown in code-unit order of path and then
 * of name, and how many there are; absent where the record keeps no readings.
 * The addon finds them in one pass over the readings section.
 */
function ranBothWaysAmong(
  record: Uint8Array,
  tests: ReturnType<typeof decodeExecutionTests>,
  listed: readonly string[],
  limit: number,
): { readonly ranBothWays: readonly RanBothWays[]; readonly ranBothWaysTotal: number } | undefined {
  const { index, readings } = caseSectionsOf(record);
  if (index === undefined || readings === undefined) return undefined;
  const { cases, total } = ranBothWays(readings, limit, listed);
  const ranBothWaysOf = cases
    .flatMap(({ id, passed, threw }) => {
      const test = tests.find((named) => named.id === id); // at most `limit` lookups
      return test === undefined ? [] : [{ file: test.file, name: test.name, passed, threw }];
    })
    .sort((left, right) => codeUnitOrder(left.file, right.file) || codeUnitOrder(left.name, right.name));
  return { ranBothWays: ranBothWaysOf, ranBothWaysTotal: total };
}
