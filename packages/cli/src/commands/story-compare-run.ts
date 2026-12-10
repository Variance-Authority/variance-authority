/**
 * Labels compared over a whole run: `--compare <a>,<b>` with no case named.
 *
 * Each case that has a reading under every label is compared on its own, by the
 * comparison one case gets, and only what it adds to the answer is kept: one
 * case's readings are held at a time. A change reaches many cases the same way,
 * so cases whose first listed difference is the same are one entry, with one of
 * them to open. A case nothing separates is called that only when its whole
 * story was compared; otherwise the answer is that it cannot tell.
 */

import { compareReadings, type Comparison, type Order, type PlaceDifference, type StoryEntry } from '@variance-authority/sense/story';
import { quoted } from '../direct-call.js';
import { OperatorError } from '../exit.js';
import { labelled, LISTED, listed, MAY_BE_LOST, momentText, placeText, unsteadyText, verdict } from './story-compare.js';
import { caseOf } from './story-list.js';

/** One thing that separates the sides of a case: what `sides` did on every reading and the rest on none, or an order. */
export type Difference =
  | { readonly sides: readonly string[]; readonly place: PlaceDifference }
  | { readonly sides: readonly string[]; readonly said: string }
  | { readonly order: Order };

/** Cases whose first listed difference is the same. */
export interface RunEntry {
  readonly cases: number;
  readonly first: Difference;
  /** The first thing each other set of sides holds, where every case of the entry holds the same. */
  readonly against?: readonly Difference[];
  /** How many of the cases threw in a reading, by label. */
  readonly threw: Readonly<Record<string, number>>;
  /** Cases with a reading whose end the collector did not see, so whether it threw is not known. */
  readonly endNotSeen: number;
  /** Cases with an incomplete story: what one side lacks there may only be in the part not recorded. */
  readonly incomplete: number;
  /** The first of the cases, to compare on its own. */
  readonly open: { readonly file: string; readonly name: string; readonly project?: string };
}

/** Every case with a reading under each label, compared. */
export interface ComparedRun {
  readonly labels: readonly string[];
  /** Cases compared: `parted`, `same` and `cannotTell.cases` add up to it. */
  readonly cases: number;
  readonly parted: number;
  /** Cases nothing separates, every file they ran compared and every story whole. */
  readonly same: number;
  /** Cases nothing separates in what was compared, and why that is not all of it, the file most cases left out first; one case can be under both reasons. */
  readonly cannotTell: { readonly cases: number; readonly leftOut: readonly { readonly file: string; readonly cases: number }[]; readonly incomplete: number };
  /** Cases with a reading under another of the labels and none under this one, by label: not compared. */
  readonly missing: Readonly<Record<string, number>>;
  /** Cases compared with one reading on a side. */
  readonly single: number;
  /** What differs between readings of one side as well, over every case. */
  readonly unsteady: Comparison['unsteady'];
  /** The entry with the most cases first. */
  readonly entries: readonly RunEntry[];
}

/** Compare `labels` for every case of `stories` that has a reading under each. */
export function compareRun(root: string, stories: readonly StoryEntry[], labels: readonly string[]): ComparedRun {
  const entries = new Map<string, { cases: number; first: Difference; against: readonly Difference[]; threw: number[]; endNotSeen: number; incomplete: number; open: RunEntry['open'] }>();
  const leftOut = new Map<string, number>();
  const missing = labels.map(() => 0);
  const unsteady = { places: 0, said: 0, order: 0 };
  let [cases, parted, unknown, incomplete, single] = [0, 0, 0, 0, 0];
  for (const readings of byCase(stories)) {
    const sides = labels.map((name) => ({ name, readings: readings.filter((entry) => labelled(entry) === name) }));
    if (sides.every((side) => side.readings.length === 0)) continue;
    if (sides.some((side) => side.readings.length === 0)) {
      for (const [at, side] of sides.entries()) if (side.readings.length === 0) missing[at]! += 1;
      continue;
    }
    const comparison = compareReadings(root, sides);
    cases += 1;
    if (comparison.single) single += 1;
    for (const kind of ['places', 'said', 'order'] as const) unsteady[kind] += comparison.unsteady[kind];
    const settled = verdict(comparison);
    if (settled !== 'parted') {
      if (settled === 'cannot tell') unknown += 1;
      if (comparison.incomplete > 0) incomplete += 1;
      for (const file of comparison.leftOut) leftOut.set(file, (leftOut.get(file) ?? 0) + 1);
      continue;
    }
    parted += 1;
    const [first, ...against] = firsts(comparison);
    const key = JSON.stringify(first);
    const { file, name, project } = readings[0]!;
    const entry = entries.get(key) ?? { cases: 0, first: first!, against, threw: labels.map(() => 0), endNotSeen: 0, incomplete: 0, open: { file, name, ...(project === undefined ? {} : { project }) } };
    entries.set(key, entry);
    entry.cases += 1;
    if (comparison.incomplete > 0) entry.incomplete += 1;
    if (JSON.stringify(entry.against) !== JSON.stringify(against)) entry.against = [];
    for (const [at, side] of comparison.sides.entries()) if (side.stopped > 0) entry.threw[at]! += 1;
    if (sides.some((side) => side.readings.some((reading) => reading.stopped === undefined))) entry.endNotSeen += 1;
  }
  if (cases === 0) {
    const kept = [...new Set(stories.map(labelled))].sort();
    throw new OperatorError(`no case has a reading under ${listed(labels)}; the labels kept are ${kept.join(', ')}`);
  }
  const byLabel = (counts: readonly number[]): Record<string, number> => Object.fromEntries(labels.map((label, at) => [label, counts[at]!]));
  return {
    labels, cases, parted, same: cases - parted - unknown,
    cannotTell: { cases: unknown, leftOut: [...leftOut].map(([file, count]) => ({ file, cases: count })).sort((one, two) => two.cases - one.cases), incomplete },
    missing: byLabel(missing),
    single, unsteady,
    entries: [...entries.values()].sort((one, two) => two.cases - one.cases).map(({ against, threw, ...entry }) => ({
      ...entry,
      ...(against.length === 0 ? {} : { against }),
      threw: byLabel(threw),
    })),
  };
}

/** The readings of one case at a time, from a listing that keeps a case's readings together. */
function* byCase(stories: readonly StoryEntry[]): Generator<readonly StoryEntry[]> {
  let start = 0;
  for (let at = 1; at <= stories.length; at += 1) {
    if (at < stories.length && caseOf(stories[at]!) === caseOf(stories[start]!)) continue;
    if (at > start) yield stories.slice(start, at);
    start = at;
  }
}

/** The first difference each set of sides holds, in the order a comparison lists them; the first order when no side holds anything alone. */
function firsts({ only, orders }: Comparison): Difference[] {
  const held = only.map(({ sides, places, said }): Difference => (places.length > 0 ? { sides, place: places[0]! } : { sides, said: said[0]! }));
  return held.length > 0 || orders.length === 0 ? held : [{ order: orders[0]! }];
}

/** A compared run as text: the counts, what cannot be told and why, then each entry with the command that opens one of its cases. */
export function formatRun(run: ComparedRun, format: 'text' | 'json'): string {
  if (format === 'json') return `${JSON.stringify({ run }, null, 2)}\n`;
  const { cannotTell, entries, labels } = run;
  const text = [
    `compare  ${counted(run.cases)} with a reading under ${listed(labels)}`,
    `  ${run.parted} parted, nothing separates ${run.same}, cannot tell ${cannotTell.cases}`,
  ];
  for (const label of labels) {
    const count = run.missing[label]!;
    if (count > 0) text.push(`  not compared, with no reading under ${label}: ${counted(count)}`);
  }
  if (run.single > 0) {
    text.push(`  one reading on a side in ${counted(run.single)}: what differs there may be a run that went another way, not the side`);
  }
  if (cannotTell.cases > 0) {
    const files = cannotTell.leftOut;
    text.push('', '  cannot tell, because nothing separates the sides in what was compared:');
    for (const { file, cases } of files.slice(0, LISTED)) text.push(`    ${counted(cases)} left out ${file}, run at a text whose regions the record cannot name`);
    if (files.length > LISTED) text.push(`    and ${files.length - LISTED} more ${files.length - LISTED === 1 ? 'file' : 'files'} left out; --format json lists them`);
    if (cannotTell.incomplete > 0) text.push(`    ${counted(cannotTell.incomplete)} ${cannotTell.incomplete === 1 ? 'has' : 'have'} an incomplete story`);
  }
  for (const { cases, first, against = [], threw, endNotSeen, incomplete, open } of entries.slice(0, LISTED)) {
    const ended = labels.every((label) => threw[label] === 0)
      ? endNotSeen === 0 ? 'none threw' : 'none seen to throw'
      : listed(labels.map((label, at) => `${threw[label]} ${at === 0 ? 'threw ' : ''}under ${label}`));
    const project = open.project === undefined ? '' : ` --project ${quoted(open.project)}`;
    text.push(
      '', `  ${counted(cases)}, ${ended}${endNotSeen === 0 ? '' : `, the end of ${endNotSeen} not seen`}`,
      ...[first, ...against].flatMap(differenceText),
      ...(incomplete === 0 ? [] : [`    ${incomplete} of them ${incomplete === 1 ? 'has' : 'have'} an incomplete story: ${MAY_BE_LOST}`]),
      `    variance story --file ${quoted(open.file)} --name ${quoted(open.name)}${project} --compare ${quoted(labels.join(','))}`,
    );
  }
  if (entries.length > LISTED) text.push('', `  and ${entries.length - LISTED} more ${entries.length - LISTED === 1 ? 'entry' : 'entries'}; --format json lists them, and --file narrows to one test file`);
  return `${[...text, ...unsteadyText(run.unsteady)].join('\n')}\n`;
}

function differenceText(difference: Difference): string[] {
  if ('order' in difference) {
    const { pair: [first, then], before, after } = difference.order;
    return [`    ${momentText(first)}`, `      before ${momentText(then)} under ${listed(before)}, after it under ${listed(after)}`];
  }
  return [`    only under ${listed(difference.sides)}: ${'said' in difference ? `said » ${difference.said}` : `went into ${placeText(difference.place)}`}`];
}

function counted(cases: number): string {
  return `${cases} ${cases === 1 ? 'case' : 'cases'}`;
}
