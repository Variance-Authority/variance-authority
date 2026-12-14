/**
 * A flaky case compared from the record every run writes, with no story taped:
 * `--compare outcome` falls back here, and `compareOutcomes` says what it tells.
 */

import { compareOutcomes, MOVED, movedHeading, movedText, NOTHING_SEPARATES, ONLY_PASSED, ONLY_THREW, recordedReadings, regionText, SINGLE, unsteadyText, type OutcomeComparison, type StoryEntry } from '@variance-authority/sense/story';
import { OperatorError } from '../exit.js';
import { LISTED, listed } from './story-compare.js';

/** The answer when the record's readings are compared. */
export interface RecordedOutcomes {
  readonly outcomes: OutcomeComparison;
}

/**
 * The one case the record holds under `name` that no story among `stories` is
 * taped for, as `find` reads it; nothing when there is no name, a story is
 * taped, or the record holds none. A name two files hold is refused.
 */
export function untapedCase<Found extends { readonly file: string }>(
  stories: readonly StoryEntry[],
  name: string | undefined,
  file: string | undefined,
  find: (name: string) => readonly Found[],
): Found | undefined {
  if (name === undefined || stories.some((entry) => (file === undefined || entry.file === file) && entry.name === name)) return undefined;
  const found = find(name);
  const files = [...new Set(found.map((one) => one.file))];
  if (files.length > 1) {
    throw new OperatorError(`--name ${name} is a case in ${listed(files)}; name the file with --file`);
  }
  return found[0];
}

/**
 * The case `name` names, compared by outcome from the readings the record
 * keeps of it; nothing when a story of it is taped among `stories`, or no
 * record keeps an earlier reading of it, so the story's own answer is given.
 */
export function recordedOutcomes(root: string, stories: readonly StoryEntry[], name: string | undefined, file: string | undefined): RecordedOutcomes | undefined {
  const recorded = untapedCase(stories, name, file, (named) => recordedReadings(root, named, file));
  if (recorded === undefined) return undefined;
  const outcomes = compareOutcomes(recorded);
  if (outcomes !== undefined) return { outcomes };
  const runsOf = (readings: readonly { readonly count: number }[]) => readings.reduce((sum, reading) => sum + reading.count, 0);
  const told = recorded.readings.filter((reading) => reading.stopped !== undefined);
  const untold = runsOf(recorded.readings) - runsOf(told);
  const which = `${recorded.file} > ${recorded.name}`;
  const again = 'run it until it has passed and thrown, twice each';
  if (told.length === 0) {
    throw new OperatorError(`none of the ${untold} runs the record keeps of ${which} says how it ended, so there is no outcome to compare; ${again}`);
  }
  const runs = runsOf(told);
  const had = told[0]!.stopped === true ? 'threw' : 'passed';
  const more = untold === 0 ? '' : `, and ${untold} more says nothing`;
  throw new OperatorError(
    untold === 0
      ? `every one of the ${runs} runs the record keeps of ${which} ${had}, so there is no other outcome to compare it with; ${again}`
      : `every one of the ${runs} ${runs === 1 ? 'run' : 'runs'} the record keeps of ${which} that says how it ended ${had}${more}, so there is no other outcome to compare it with; ${again}`,
  );
}

/**
 * A comparison of the record's readings as text: each region every run of one
 * outcome treated one way and every run of the other another, then the count
 * of what moved within an outcome as well.
 */
export function formatOutcomes(comparison: OutcomeComparison, format: 'text' | 'json'): string {
  if (format === 'json') return `${JSON.stringify({ outcomes: comparison }, null, 2)}\n`;
  const runs = (count: number): string => `${count} ${count === 1 ? 'run' : 'runs'}`;
  const text = [
    `compare  ${comparison.file} > ${comparison.name}, from the readings the record keeps`,
    `  passed (${runs(comparison.passed)}) against threw (${runs(comparison.threw)})`,
  ];
  if (comparison.single) {
    text.push(`  ${SINGLE}`);
  }
  // A region crossed with no line is one a run recorded without cadence, or drained after a drain ran past its bound; the record does not say which.
  const rows: [string, string[]][] = [
    ...MOVED.map((heading): [string, string[]] => [heading, comparison.moved.filter((moved) => movedHeading(moved) === heading).map(movedText)]),
    [ONLY_PASSED, comparison.onlyPassed.map(regionText)],
    [ONLY_THREW, comparison.onlyThrew.map(regionText)],
  ];
  for (const [heading, listed] of rows) {
    if (listed.length === 0) continue;
    text.push('', `  ${heading}, on every run:`);
    for (const line of listed.slice(0, LISTED)) text.push(`    ${line}`);
    if (listed.length > LISTED) text.push(`    and ${listed.length - LISTED} more regions`);
  }
  if (rows.every(([, listed]) => listed.length === 0)) {
    text.push('', `  ${NOTHING_SEPARATES}`);
  }
  const unsteady = unsteadyText(comparison.unsteady);
  if (unsteady !== undefined) text.push('', `  ${unsteady}`);
  return `${text.join('\n')}\n`;
}
