/**
 * The `docs_slowest_tests` answer as text. Per suite it reads as a story: which
 * record this is, whose and how old, then the cases closest to their limit,
 * the slowest files, and the slowest cases, each under a first line that names
 * the scope it applied. Asked for cases over a time, the question is about
 * cases, so the files stand aside. Files whose runs named their machines are
 * ranked once per class of machine, since a figure compares only within one.
 */

// compass: variance-authority.report.agent-surface

import type {
  DurationScope,
  RecordedCaseDurations,
  RecordedDurations,
  ScopeCounts,
  TimedTestCase,
} from '@variance-authority/sense/recorded';
import type { RecordOrigin } from '@variance-authority/sense/mainline';
import { ago } from '@variance-authority/sense/record-upkeep';
import { aroundText } from '@variance-authority/sense/cases';
import { describeMachine } from '@variance-authority/sense/machine';
import { shareOf } from '@variance-authority/sense/record';

/** A duration as a reader compares them: milliseconds under a second, seconds to a tenth above. */
export function spent(milliseconds: number): string {
  return milliseconds < 1000 ? `${milliseconds} ms` : `${(milliseconds / 1000).toFixed(1)} s`;
}

/** How much of a commit's name an answer prints: enough to find it, short enough to read. */
const COMMIT_WIDTH = 12;

const WHOSE: Readonly<Record<RecordOrigin, string>> = {
  own: "this checkout's record",
  mainline: 'the fetched mainline record',
  primary: "the primary checkout's record",
};

/** The time asked for as it was asked: tenths would move a threshold such as 4.96 s. */
function asked(over: number): string {
  return over % 100 === 0 ? spent(over) : `${over} ms`;
}

/** The answer, from what each suite's recording said, read at `now`; `over` is the time asked for, in milliseconds. */
export function formatSlowest(
  suites: readonly RecordedDurations[],
  scope: DurationScope,
  over: number | undefined,
  now: number,
): string {
  const lines: string[] = [];
  const where = placeOf(scope);
  const atLeast = over === undefined ? '' : `, at least ${asked(over)}`;
  for (const suite of suites) {
    const of = suite.suite === undefined ? '' : `, suite ${suite.suite}`;
    // Cases are not yet ranked per machine: where the files ran on more than one, their headers say so.
    const mixed = 'machines' in suite && (suite.machines?.length ?? 0) > 1 ? `, on ${suite.machines!.length} classes of machine together` : '';
    if (lines.length > 0) lines.push('');
    const told = [
      recordLine(suite, now),
      closestSection(suite.cases, `Closest to their limit${of}${where}${atLeast}${mixed}`),
      ...(over === undefined ? fileSections(suite, `Slowest recorded test files${of}${where}`, scope) : []),
      section(suite.cases, `Slowest recorded test cases${of}${where}${atLeast}${mixed}`, 'case', scope, (row) =>
        `${row.file}  ${'name' in row ? row.name : ''}`, over),
    ];
    lines.push(...told.filter((part) => part.length > 0).flatMap((part, at) => (at === 0 ? part : ['', ...part])));
  }
  return lines.join('\n');
}

/**
 * The slowest files, once for each class of machine they ran on where the runs
 * named one. What no class holds alone — the untimed files, the unrecorded
 * paths — is counted once, under the last.
 */
function fileSections(suite: RecordedDurations, named: string, scope: DurationScope): string[][] {
  const file = (row: Row): string => row.file;
  if ('unread' in suite || suite.machines === undefined) return [section(suite, named, 'file', scope, file)];
  const { machines } = suite;
  return machines.map(({ machine, slowest, timed }, at) => {
    const last = at === machines.length - 1;
    const on = machine === undefined ? 'a machine its run did not name' : describeMachine(machine);
    const read = { ...suite, slowest, timed, untimed: last ? suite.untimed : 0, scope: last ? suite.scope : { ...suite.scope, unrecorded: [] } };
    return section(read, `${named}, on ${on}`, 'file', scope, file);
  });
}

/** What an answer holds of the record it read, or why it read none. */
type RecordRead =
  | { readonly suite?: string; readonly recording: string; readonly origin: RecordOrigin; readonly commit?: string; readonly landed?: string }
  | { readonly unread: string };

/** Which record this suite's answer read: whose run, at which commit, how old. An unread one says why where it is listed. */
export function recordLine(suite: RecordRead, now: number): string[] {
  if ('unread' in suite) return [];
  const named = suite.suite === undefined ? 'Read' : `Suite ${suite.suite} read`;
  return [`${named} ${WHOSE[suite.origin]}${takenAt(suite, now)}, ${suite.recording}.`];
}

/** One answer per suite: the record it read, then what `told` says of it under `title` and the suite's name. */
export function eachSuite<S extends RecordRead & { readonly suite?: string }>(
  suites: readonly S[],
  now: number,
  title: string,
  told: (suite: S, named: string) => string[],
): string {
  return suites
    .map((suite) => {
      const named = `${title}${suite.suite === undefined ? '' : `, suite ${suite.suite}`}`;
      return [...recordLine(suite, now).flatMap((line) => [line, '']), ...told(suite, named)].join('\n');
    })
    .join('\n\n');
}

function takenAt({ commit, landed }: { readonly commit?: string; readonly landed?: string }, now: number): string {
  const at = commit === undefined ? ', which names no commit' : ` at ${commit.slice(0, COMMIT_WIDTH)}`;
  if (landed !== undefined) return `${at}, landed ${ago(landed, now)}`;
  return commit === undefined ? at : `${at}, landed at a time the record does not hold`;
}

/**
 * The cases that ran the largest share of their limit, each as its run and its
 * limit, over its slowest statement — never as a breach: the run spans hooks
 * and attempts, the limit one attempt, so a passing case can read above it.
 */
function closestSection(cases: RecordedCaseDurations, named: string): string[] {
  if ('unread' in cases || cases.timed === 0) return [];
  if (cases.limited === 0) return [`${named}: none of the ${cases.timed} timed case(s) has a recorded limit, so they are listed by time alone.`];
  const pair = ({ duration, limit }: TimedTestCase): string => {
    const [run, held] = [spent(duration), spent(limit!)];
    // Tenths would read 4,960 ms of 5,000 as the whole limit spent.
    return run === held && duration !== limit ? `${duration} ms of ${limit} ms` : `${run} of ${held}`;
  };
  const wide = Math.max(...cases.closest.map((row) => pair(row).length));
  const unlimited = cases.timed - cases.limited;
  return [
    `${named}, each as run and limit:`,
    ...cases.closest.flatMap((row) => [
      `  ${pair(row).padStart(wide)}  ${row.file}  ${row.name}`,
      ...statementLine(row, wide + 4),
    ]),
    `${cases.closest.length} of ${cases.limited} limited case(s) shown` +
      `${unlimited === 0 ? '.' : `; ${unlimited} timed case(s) have no recorded limit.`}`,
  ];
}

/** The scope as the first line says it: `, under a, that entered b`. */
function placeOf(scope: DurationScope): string {
  const from = scope.from === undefined ? '' : `, under ${scope.from.join(' or ')}`;
  const to = scope.to === undefined ? '' : `, that entered ${scope.to.join(' or ')}`;
  return `${from}${to}`;
}

type Read = RecordedDurations | RecordedCaseDurations;
type Row = { readonly file: string; readonly duration: number; readonly name?: string; readonly times?: TimedTestCase['times'] };

const WHOLE = 100;
const MICROS = 1000;

/**
 * The line under a cut case whose slowest statement held a millisecond or more,
 * indented to the case's label: the first reached among equals, its file line,
 * its nearest millisecond, and its share of the case as `variance story` gives it.
 */
function statementLine({ file, duration, times }: Row, indent: number): string[] {
  const slowest = times?.reduce((held, time) => (time.time > held.time ? time : held));
  if (slowest === undefined || slowest.time < MICROS) return [];
  const took = Math.round(slowest.time / MICROS);
  const share = shareOf(slowest.time, duration) ?? WHOLE;
  const around = aroundText(slowest);
  return [`${' '.repeat(indent)}slowest statement ${file}:${slowest.line}, ${spent(took)}, ${share}% of the case${around === undefined ? '' : `; ${around}`}`];
}

function section(
  read: Read,
  named: string,
  noun: 'file' | 'case',
  scope: DurationScope,
  label: (row: Row) => string,
  over?: number,
): string[] {
  if ('unread' in read) return [`${named}: none read from ${read.recording}, ${read.unread}.`];
  const unrecorded = unrecordedLine(read.scope, read.recording);
  const faster = 'faster' in read ? read.faster : 0;
  const total = read.timed + read.untimed + faster;
  if (total === 0 && scope.from === undefined && scope.to === undefined) {
    return [`${named}: ${read.recording} holds no ${noun}.`];
  }
  if (total === 0) {
    // When no `to` path has a row, the first line already says so.
    const silent = scope.to !== undefined && read.scope.unrecorded.length === scope.to.length;
    return [`${named}: ${emptyScope(read.scope, noun, scope, read.recording)}`, ...(silent ? [] : unrecorded)];
  }
  if (read.timed === 0 && faster > 0) {
    return [
      `${named}: none of the ${faster} timed ${noun}(s) ran at least ${asked(over!)}` +
        `${read.untimed === 0 ? '.' : `; ${read.untimed} recorded ${noun}(s) have no duration.`}`,
      ...unrecorded,
    ];
  }
  if (read.timed === 0) {
    return [
      `${named}: none of the ${total} ${noun}(s) in ${read.recording} has a recorded duration. ` +
        'The next recorded run stores what its runner reports.',
      ...unrecorded,
    ];
  }
  const rows: readonly Row[] = read.slowest;
  const wide = Math.max(...rows.map((row) => spent(row.duration).length));
  return [
    `${named}, as their runner timed them:`,
    ...rows.flatMap((row) => [`  ${spent(row.duration).padStart(wide)}  ${label(row)}`, ...statementLine(row, wide + 4)]),
    `${rows.length} of ${read.timed} timed ${noun}(s) shown` +
      `${faster === 0 ? '' : `; ${faster} ran faster`}` +
      `${read.untimed === 0 ? '.' : `; ${read.untimed} recorded ${noun}(s) have no duration.`}`,
    ...unrecorded,
  ];
}

/**
 * Which half of the scope matched nothing, since an empty table would say no
 * half did — that no test is slow here, which nobody measured.
 */
function emptyScope(counts: ScopeCounts, noun: string, scope: DurationScope, recording: string): string {
  const from = scope.from?.join(' or ');
  const to = scope.to?.join(' or ');
  if (to !== undefined && counts.unrecorded.length === scope.to!.length) {
    return `${recording} holds no row at ${to}, so it cannot say which ${noun}s entered it.`;
  }
  if (from !== undefined && counts.declared === 0) return `no recorded ${noun} in ${recording} is declared under ${from}.`;
  if (to !== undefined && counts.entered === 0) return `no recorded ${noun} in ${recording} entered ${to}.`;
  return `no recorded ${noun} under ${from} entered ${to}, in ${recording}.`;
}

/** A `to` path the record holds no row for, named as unrecorded rather than as slow-free. */
function unrecordedLine(counts: ScopeCounts, recording: string): string[] {
  if (counts.unrecorded.length === 0) return [];
  const paths = counts.unrecorded.map((path) => `\`${path}\``).join(', ');
  return [
    `Unrecorded: ${paths} ${counts.unrecorded.length === 1 ? 'has' : 'have'} no row in ${recording}, ` +
      'which says nothing about whether a test enters it.',
  ];
}
