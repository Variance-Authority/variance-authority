import { instant } from './instant.js';
import type { Instability } from './instability.js';
import { historyRunKey, type RunRecord, type SweepExamination } from './observation.js';
import type { Flakiness, FlakyCause, Window } from './store.js';

/**
 * How often a subject has failed to read the same way twice, over a window.
 *
 * Pure and synchronous, for the reason `churn.ts` is: these numbers decide
 * whether somebody spends a day on a fixture or dismisses a finding, and every
 * way of getting them wrong is a way of being confidently wrong.
 *
 * Three rules do the work here, and each of them is the difference between a
 * measurement and a number that merely looks like one.
 *
 * **A rate needs a denominator that was actually asked.** A normal run reads a
 * subject twice only once the comparison called it `changed`. So a subject that
 * was green in eighteen runs was never asked whether it agrees with itself, and
 * dividing occurrences by *runs* would report a flake that fires every single
 * time it is examined as firing one run in ten. The denominator is therefore
 * **sweeps that examined this subject**, and when no such sweep has run,
 * there is no rate at all. Absent, not zero.
 *
 * **Recency is the actionable half.** "Unstable in 6 of 20" says a fixture is bad;
 * "unstable 6 times, none in the last 9 sweeps" says somebody already fixed it,
 * and those are opposite instructions. `sweepsSince` is the second number, and it
 * is counted in sweeps for the same reason the rate is.
 *
 * **An absorbed occurrence is counted and kept apart.** A route that declared it
 * asserts on layout is not lying when its clock ticks: that instability never
 * gates and is never a finding. It is still recorded, because a rule that has
 * absorbed something in every run for six months is worth being able to ask
 * about — a declaration nobody re-reads is how a suite quietly stops watching
 * something.
 */

export interface FlakinessInput {
  readonly subject: string;

  /**
   * Every run in the window, quiet ones included. One entry per `(run, profile)`,
   * as elsewhere; the arithmetic counts distinct run ids where the question does
   * not depend on the tier.
   */
  readonly runs: readonly RunRecord[];

  /** Every instability row recorded for this subject in the window. */
  readonly occurrences: readonly Instability[];

  /** Examinations of this subject, with their own times and outcomes. */
  readonly examinations?: readonly SweepExamination[];

  readonly window?: Window;

  /** What the window's `limit` excluded, so the answer can admit to being partial. */
  readonly omittedRuns?: number;
  readonly omittedOccurrences?: number;
  readonly omittedExaminations?: number;
}

export function accumulateFlakiness(input: FlakinessInput): Flakiness {
  const window = input.window ?? {};

  for (const row of input.occurrences) {
    if (row.subject !== input.subject) {
      throw new Error(
        `flakiness for \`${input.subject}\` was given a row for \`${row.subject}\`; ` +
          'rows must be filtered to one subject, because a mixed slice invents a flake',
      );
    }
  }

  const examined = input.examinations ?? examinationsFromRuns(input);
  const runIds = new Set([...input.runs, ...examined].map(historyRunKey));
  const sweptIds = new Set(examined.map(historyRunKey));
  const disagreements = examined.filter((examination) => examination.unstable);
  const sweptOccurrences = new Set(disagreements.map(historyRunKey));

  const fired = new Set<string>();
  const absorbed = new Set<string>();
  const causes = new Map<string, { readonly cause: FlakyCause; runs: Set<string> }>();

  // The caller reports occurrences whose run the window excluded as omitted.
  const detailed = input.occurrences.filter((row) => runIds.has(historyRunKey(row)));
  for (const row of detailed) {
    const keyOfRun = historyRunKey(row);

    if (row.absorbedBy === undefined) fired.add(keyOfRun);
    else absorbed.add(keyOfRun);

    const key = `${row.component ?? ''}\u0000${row.band ?? ''}`;
    const held = causes.get(key);
    if (held === undefined) {
      causes.set(key, {
        cause: {
          ...(row.component !== undefined ? { component: row.component } : {}),
          ...(row.band !== undefined ? { band: row.band } : {}),
          runs: 0,
        },
        runs: new Set([keyOfRun]),
      });
    } else {
      held.runs.add(keyOfRun);
    }
  }

  let firstAt: string | undefined;
  let lastAt: string | undefined;
  let lastRun: string | undefined;
  let lastRunKey: string | undefined;
  let lastAtMs = Number.NEGATIVE_INFINITY;
  for (const row of [...detailed, ...disagreements]) {
    const at = instant(row.at);
    if (firstAt === undefined || at < instant(firstAt)) firstAt = row.at;
    if (at > lastAtMs) {
      lastAtMs = at;
      lastAt = row.at;
      lastRun = row.run;
      lastRunKey = historyRunKey(row);
    }
  }

  // Sweeps that happened *after* the last occurrence. Counted from the run
  // records rather than from the gap between timestamps, because "nine sweeps
  // have not seen it since" is a statement about examinations and "three weeks"
  // is a statement about the calendar — and a suite that stopped running would
  // otherwise look increasingly fixed the longer nobody looked.
  const sweepsSince =
    lastAtMs === Number.NEGATIVE_INFINITY
      ? sweptIds.size
      : new Set(
          examined
            .filter((run) => historyRunKey(run) !== lastRunKey && instant(run.at) > lastAtMs)
            .map(historyRunKey),
        ).size;

  return {
    subject: input.subject,
    window,
    runs: runIds.size,
    sweeps: sweptIds.size,
    occurrences: fired.size,
    absorbedRuns: absorbed.size,
    // Absent, never zero, when nothing has ever swept: a rate over a denominator
    // nobody asked is the "confident answer to a question that was never asked"
    // this whole package is arranged to refuse.
    ...(sweptIds.size > 0 ? { rate: sweptOccurrences.size / sweptIds.size } : {}),
    sweepsSince,
    causes: [...causes.values()]
      .map((entry) => ({ ...entry.cause, runs: entry.runs.size }))
      .sort((left, right) => {
        const byRuns = right.runs - left.runs;
        if (byRuns !== 0) return byRuns;
        const leftLabel = label(left);
        const rightLabel = label(right);
        return leftLabel < rightLabel ? -1 : leftLabel > rightLabel ? 1 : 0;
      }),
    ...(firstAt !== undefined ? { firstAt } : {}),
    ...(lastAt !== undefined ? { lastAt } : {}),
    ...(lastRun !== undefined ? { lastRun } : {}),
    omittedRuns: input.omittedRuns ?? 0,
    omittedOccurrences: input.omittedOccurrences ?? 0,
    ...(input.omittedExaminations ? { omittedExaminations: input.omittedExaminations } : {}),
  };
}

function examinationsFromRuns(input: FlakinessInput): readonly SweepExamination[] {
  const key = (row: Pick<RunRecord, 'project' | 'run' | 'profile' | 'at'>) =>
    JSON.stringify([row.project, row.run, row.profile, instant(row.at)]);
  const disagreed = new Set(input.occurrences.map(key));
  return input.runs.filter((run) => run.swept === true && run.examinedSubjects?.includes(input.subject))
    .map((run) => ({ ...run, unstable: disagreed.has(key(run)) }));
}

function label(cause: FlakyCause): string {
  return `${cause.component ?? ''} ${cause.band ?? ''}`;
}

/**
 * The one sentence a report, a comment or an agent prints under a finding.
 *
 * Written here rather than at each surface because there are four of them and the
 * distinction they must not lose is subtle: an absent record, a record with
 * nothing in it, and a record that says this stopped happening are three
 * different instructions to whoever reads them.
 */
export function describeFlakiness(flakiness: Flakiness): string {
  const { occurrences, absorbedRuns, sweeps, sweepsSince, rate } = flakiness;
  const omitted = flakiness.omittedExaminations ? `. The limit omitted ${flakiness.omittedExaminations} examination(s)` : '';

  if (occurrences === 0 && absorbedRuns === 0 && !(rate !== undefined && rate > 0)) {
    return (sweeps === 0
      ? 'no sweep in this window is recorded as having examined this subject, so its stability is unknown'
      : `not seen to read differently in ${sweeps} sweep(s) of this window`) + omitted;
  }

  const share =
    rate === undefined
      ? `${occurrences} run(s) — the rate is unknown because no sweep in this window is recorded as having examined this subject`
      : `${occurrences > 0 ? `${occurrences} run(s), ` : ''}${Math.round(rate * 100)}% of the ${sweeps} sweep(s) that asked`;

  const since = sweepsSince === 0 ? '' : `, and ${sweepsSince} sweep(s) have not seen it since`;

  const declared =
    absorbedRuns === 0
      ? ''
      : `. A further ${absorbedRuns} run(s) read differently entirely in bands this subject does ` +
        'not assert on, which is working as declared and is counted separately';

  return `read differently in ${share}${since}${declared}${omitted}`;
}
