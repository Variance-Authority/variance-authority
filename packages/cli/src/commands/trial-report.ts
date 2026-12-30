// compass: variance-authority.reach
/** What a selection trial found, from its rows alone. */

import { groupBy } from '@variance-authority/core/append';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { durationText } from '@variance-authority/core/shard';
import { ratio } from './coverage-summary.js';
import { listed, many, mostFirst } from './prose-counts.js';
import { fellBack, isKept, missedIn, tallyOf, unknownIn, type KeptRow, type TrialRow } from './trial-row.js';

const CONFIDENCE = 0.95;

/** The report over `rows`, with `notes` on the ones that could not be read. */
export function trialReport(rows: readonly TrialRow[], notes: readonly string[] = []): string {
  const inOrder = [...rows].sort((left, right) => codeUnitOrder(left.at, right.at));
  const kept = inOrder.filter(isKept);
  const lines = [headOfReport(kept), ...unreadLines(inOrder), ...notes];
  if (kept.length === 0) return `${lines.join('\n')}\n`;
  const pulls = groupBy(kept, whoseOf);
  return `${[
    ...lines,
    '',
    savedLine(kept),
    ...fallbackLines(pulls),
    '',
    ...failureLines(pulls),
    ...rateLines(pulls),
    '',
    'To turn selection on, remove `variance trial run` and its `--` from the test command. A pull request then runs only the test files selection chooses, and a push to the mainline still runs every test.',
  ].join('\n')}\n`;
}

const whoseOf = ({ pull, head }: TrialRow): string => (pull === undefined ? head?.slice(0, 9) ?? 'no commit' : `#${pull}`);

function headOfReport(kept: readonly KeptRow[]): string {
  if (kept.length === 0) return 'Selection trial: no run says what its tests did, so there is nothing to report.';
  const suites = [...new Set(kept.flatMap(({ suite }) => suite === undefined ? [] : [`\`${suite}\``]))];
  const versions = [...new Set(kept.map(({ version }) => version))];
  const days = [...new Set([kept[0]!.at.slice(0, 10), kept.at(-1)!.at.slice(0, 10)])];
  return `Selection trial${suites.length === 0 ? '' : ` of ${suites.join(', ')}`}: ${many(new Set(kept.map(whoseOf)).size, 'pull request')}, ${many(kept.length, 'run')}, ${days.join(' to ')}.`
    + (versions.length === 1 ? '' : ` Versions ${versions.join(', ')} computed the selections.`);
}

/** The runs left out, by reason, each with whose they are: one may hide a failure, so a reader opens it. */
function unreadLines(rows: readonly TrialRow[]): readonly string[] {
  const unread = rows.flatMap((row) => (isKept(row) ? [] : [row]));
  if (unread.length === 0) return [];
  const by = groupBy(unread, (row) => row.unread);
  return [
    `${many(unread.length, 'more run')} ${unread.length === 1 ? 'is' : 'are'} not counted:`,
    ...mostFirst(unread.map((row) => row.unread)).map(([why]) => `  ${[...new Set(by.get(why)!.map(whoseOf))].join(', ')}: ${why}`),
  ];
}

/** Each reason once with how often it was given, the most given first. */
function reasons(said: readonly string[]): string {
  return mostFirst(said).map(([why, times]) => (times === 1 ? why : `${why} (${times} times)`)).join('; ');
}

function savedLine(kept: readonly KeptRow[]): string {
  const total = { files: 0, skipped: 0, ms: 0, skippedMs: 0, untimed: 0 };
  for (const row of kept) {
    const tally = tallyOf(row);
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += tally[key];
  }
  const { files, skipped, ms, skippedMs, untimed } = total;
  return `Selection would have skipped ${ratio(skipped, files)} of the test files that ran (${skipped} of ${files})${ms === 0 ? '' : ` and ${ratio(skippedMs, ms)} of the test time (${durationText(skippedMs)} of ${durationText(ms)})`}.`
    + (untimed === 0 ? '' : ` ${many(untimed, 'test file')} recorded no time and ${untimed === 1 ? 'is' : 'are'} left out of the time.`);
}

function fallbackLines(pulls: ReadonlyMap<string, readonly KeptRow[]>): readonly string[] {
  const fell = [...pulls].flatMap(([whose, rows]) => rows.flatMap((row) => {
    const back = fellBack(row);
    return back === undefined ? [] : [{ whose, ...back }];
  }));
  if (fell.length === 0) return ['No pull request fell back: the record answered for every change.'];
  const went = (to: 'suite' | 'imports', where: string): readonly string[] => {
    const those = fell.filter((one) => one.to === to);
    return those.length === 0 ? [] : [`  ${many(those.length, 'run')} to ${where}: ${reasons(those.map(({ why }) => why))}.`];
  };
  return [
    `${new Set(fell.map(({ whose }) => whose)).size} of ${pulls.size} fell back, so selection would not have chosen by what each test ran:`,
    ...went('suite', 'the whole suite'),
    ...went('imports', 'the tests that import the change'),
  ];
}

function failureLines(pulls: ReadonlyMap<string, readonly KeptRow[]>): readonly string[] {
  const missed: string[] = [];
  const caught: string[] = [];
  const unknown: string[] = [];
  for (const [whose, rows] of pulls) {
    for (const file of new Set(rows.flatMap(unknownIn))) unknown.push(`  Not known: ${whose} ${file} did not finish, and selection would have skipped it`);
    const seen = new Map<string, { readonly file: string; readonly miss: boolean; readonly cases: Set<string>; readonly unread: Set<string> }>();
    for (const row of rows) {
      const misses = new Set(missedIn(row));
      const skipped = new Set(unknownIn(row));
      for (const failure of row.failed) {
        if (skipped.has(failure.file)) continue;
        const miss = misses.has(failure);
        const key = JSON.stringify([failure.file, miss]);
        const held = seen.get(key) ?? { file: failure.file, miss, cases: new Set<string>(), unread: new Set<string>() };
        for (const name of failure.cases) held.cases.add(name);
        for (const file of row.selection?.unread ?? []) held.unread.add(file);
        seen.set(key, held);
      }
    }
    for (const { file, miss, cases, unread } of seen.values()) {
      const named = `${whose} ${file}: ${cases.size === 0 ? 'it did not finish' : [...cases].join(', ')}`;
      if (!miss) caught.push(`  Would have run: ${named}`);
      else missed.push(`  Missed: ${named} (status change${unread.size === 0 ? '' : `; the record says nothing about ${listed([...unread])}`})`);
    }
  }
  if (missed.length + caught.length + unknown.length === 0) return ['No test failed.'];
  return ['Every test file that failed or did not finish:', ...missed, ...unknown, ...caught];
}

/**
 * The miss rate per pull request, because its failures share one change and so
 * one cause. Only a pull request that failed a test and would have skipped
 * some could have shown a miss.
 */
function rateLines(pulls: ReadonlyMap<string, readonly KeptRow[]>): readonly string[] {
  const failing = [...pulls.values()].filter((rows) => rows.some((row) => row.failed.length > 0 && (row.selection?.skip.length ?? 0) > 0));
  const could = failing.filter((rows) => rows.some((row) => missedIn(row).length > 0) || rows.every((row) => unknownIn(row).length === 0));
  const out = failing.length - could.length;
  const left = out === 0 ? [] : [`${many(out, 'pull request')} ${out === 1 ? 'is' : 'are'} left out of the rate, because a test file selection would have skipped did not finish. Each may be a missed failure: a file that throws in a hook or while it loads does not finish, and neither does one a suite never reached because it stopped at its first failure. Read the run of each file marked \`Not known\`.`];
  if (could.length === 0) return [...left, 'No pull request failed a test, had tests to skip and finished them, so the trial says nothing yet about how often selection misses a failure.'];
  const missed = could.filter((rows) => rows.some((row) => missedIn(row).length > 0)).length;
  const bound = missBound(missed, could.length);
  return [
    `Selection would have missed a failure on ${missed} of the ${many(could.length, 'pull request')} that failed a test and had tests to skip (${ratio(missed, could.length)}). `
    + `With ${CONFIDENCE * 100}% confidence the rate is at most ${(Math.ceil(bound * 1000) / 10).toFixed(1)}%.`,
    ...left,
    'A missed failure is a test file that failed and that selection would have skipped. A flaky failure counts as one.',
  ];
}

/** The one-sided upper bound on a rate seen `missed` times in `of`: the exact binomial one, by Clopper and Pearson. */
export function missBound(missed: number, of: number): number {
  if (missed >= of) return 1;
  let low = missed / of;
  let high = 1;
  for (let step = 0; step < 50; step += 1) {
    const rate = (low + high) / 2;
    if (atMost(missed, of, rate) > 1 - CONFIDENCE) low = rate;
    else high = rate;
  }
  return high;
}

/** How likely `missed` or fewer of `of` are at `rate`, summed over logarithms so a large `of` does not underflow. */
function atMost(missed: number, of: number, rate: number): number {
  let term = of * Math.log1p(-rate);
  let sum = Math.exp(term);
  for (let at = 1; at <= missed; at += 1) {
    term += Math.log((of - at + 1) / at) + Math.log(rate) - Math.log1p(-rate);
    sum += Math.exp(term);
  }
  return sum;
}

/** The one line of a run the trial does not count. */
export const uncountedLine = (why: string): string => `Selection trial: this run is not counted, because ${why}. Every test was asked to run.`;

/** The one line a pull request sees. */
export function trialLine(row: TrialRow): string {
  if (!isKept(row)) return uncountedLine(row.unread);
  const fell = fellBack(row);
  const { files, skipped, ms, skippedMs } = tallyOf(row);
  if (fell?.to === 'suite') return `Selection trial: selection would have run the whole suite, because ${fell.why}.`;
  const missed = missedIn(row).map(({ file }) => `\`${file}\``);
  const unknown = unknownIn(row).length;
  return `Selection trial: selection would have run ${files - skipped} of ${files} test files, ${durationText(ms - skippedMs)} of ${durationText(ms)}`
    + `${fell === undefined ? '' : `, chosen by imports because ${fell.why}`}. `
    + (unknown === 0 ? `All ${files} ran.` : `The run did not finish ${many(unknown, 'test file')} that selection would have skipped, so these counts are of the files that ran.`)
    + (missed.length === 0 ? '' : ` It would have skipped ${listed(missed)}, which failed.`);
}
