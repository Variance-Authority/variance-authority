/**
 * The runs at one commit, one landing each (`commit-runs.ts`).
 *
 * A test file's evidence is the rows and cases of the run that last finished
 * it, so where and when it ran, and over which texts, is that run's, and the
 * other runs at the same commit say nothing about it. A run finishes a file it
 * ran whole. A file it ran in part (`-t`, a filter, a skip) keeps the cases it
 * did not run (`layerCaseIndex`), so it stays where it stood, and the run lists
 * it as run in part, with the cases it laid into the case index of it, so a
 * reader dates each case by the run that laid its rows. A run that laid no
 * case of the file, because it kept none or executed none of the file's, says
 * so: the file's rows are both runs', its cases the earlier one's.
 */

// compass: variance-authority.reach

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { RecordedTests, StandingEntry } from './commit-runs.js';
import type { CoverageTest, TestCoverage } from './coverage.js';
import { installKey, sameInstall, type KeptInstall } from './kept-install.js';
import type { KeptTexts } from './kept-texts.js';
import { classKey, type Machine } from './machine.js';

/** One run at the record's commit, while a test file it finished has not been finished again there. */
export interface Landing extends Pick<StandingEntry, 'installed' | 'texts' | 'partly' | 'cases' | 'machine' | 'storyRun'> {
  /** The test files it finished, in code-unit order. */
  readonly files: readonly string[];
  /**
   * When it landed: one instant for a run, a span for a record that kept no
   * landings. Absent for a record seeded before landings, which was stamped
   * when it was seeded.
   */
  readonly first?: string;
  readonly latest?: string;
  /**
   * How many runs it is: one for a run, the count a record that kept no
   * landings held. A seed carries its base's landings as they are, so a seeded
   * record's are its base's runs. Absent where the record held none.
   */
  readonly runs?: number;
}

/** A run as the runs record reads it: the probes, the commit, and each test file with whether the run finished it. */
export type RanTests = Pick<TestCoverage, 'instrumentation' | 'commit'> & {
  readonly tests: readonly Pick<CoverageTest, 'file' | 'complete'>[];
  /**
   * The cases of each test file it laid into the case index, by the id the
   * index names them by (`casesRan`): the ones it executed, so a file it
   * executed none of has none. `none` when it kept no cases, so it laid none of
   * any file's.
   */
  readonly laid: ReadonlyMap<string, readonly string[]> | 'none';
  /** The machine each test file ran on, where the run names one: a fold of shards can name two. */
  readonly machines?: (file: string) => Machine | undefined;
  readonly storyRun?: string;
};

/** The texts a run ran over: one set for every file of it, or each file's own. */
export type TextsOfRun = KeptTexts | ((file: string) => KeptTexts | undefined);

/** What a run observed: the files it finished, and the ones it ran in part with the cases it laid of them. */
export interface Observed extends Pick<Landing, 'cases'>, Pick<RanTests, 'machines' | 'storyRun'> {
  readonly observed: string[];
  readonly partly: string[];
}

/**
 * The files `current` observed, and the ones it ran only in part where the
 * snapshot `prior` already held them, each in code-unit order, with the cases
 * it laid of those: none, when it kept no cases or executed none of the file's.
 * Such a file is still run in part: its incomplete row, with what its load
 * ran, is laid over the file's rows. A file the snapshot did not hold has no
 * other cases, so a run observes it either way; with no snapshot, it observes
 * every file it ran.
 */
export function observedBy(prior: RecordedTests | undefined, current: RanTests): Observed {
  const held = prior === undefined ? undefined : new Set(prior.tests.map((test) => test.file));
  const { laid } = current;
  const observed = new Set<string>();
  const partly = new Set<string>();
  for (const test of current.tests) {
    if (test.complete || held === undefined || !held.has(test.file)) observed.add(test.file);
    else partly.add(test.file);
  }
  for (const file of observed) partly.delete(file);
  const part = [...partly].sort(codeUnitOrder);
  return {
    observed: [...observed].sort(codeUnitOrder),
    partly: part,
    ...(current.machines === undefined ? {} : { machines: current.machines }),
    ...(current.storyRun === undefined ? {} : { storyRun: current.storyRun }),
    ...(part.length === 0 ? {} : { cases: Object.fromEntries(part.map((file) => [file, laid === 'none' ? [] : (laid.get(file) ?? [])])) }),
  };
}

/**
 * The files runs ran in part, gathered from every run at one stand: sorted,
 * with their cases only when each file names them, since a stand's cases are
 * known for every file it ran in part, or none.
 */
export function partOf(ran: ReadonlyMap<string, readonly string[] | undefined>): Pick<Landing, 'partly' | 'cases'> {
  const files = [...ran].sort(([one], [other]) => codeUnitOrder(one, other));
  if (files.length === 0) return {};
  const cases = files.every(([, ids]) => ids !== undefined) ? { cases: Object.fromEntries(files) as Record<string, readonly string[]> } : {};
  return { partly: files.map(([file]) => file), ...cases };
}

/**
 * The files of `of`'s `partly` that `keep` keeps, with the cases it names of
 * them, or nothing when none is left.
 */
export function partlyIn(of: Pick<Landing, 'partly' | 'cases'>, keep: (file: string) => boolean): Pick<Landing, 'partly' | 'cases'> {
  const partly = (of.partly ?? []).filter(keep);
  if (partly.length === 0) return {};
  const cases = of.cases;
  return { partly, ...(cases === undefined ? {} : { cases: Object.fromEntries(partly.flatMap((file) => (cases[file] === undefined ? [] : [[file, cases[file]]]))) }) };
}

/**
 * The landings once a run at `at` lands over `earlier`, the ones at its
 * commit: what it observed leaves every earlier landing, and one with nothing
 * left to answer for is gone. The run lands once for each class of machine its
 * files ran on and each set of texts they ran over, so a file's figures name
 * the machine that took them, and its evidence the texts it is of. `texts` is
 * the whole run's, or a function from a file to its own: a fold of shards can
 * name several.
 */
export function landingsAfter(
  earlier: readonly Landing[],
  { observed, machines, storyRun, ...ranPart }: Observed,
  at: string,
  installed: KeptInstall | undefined,
  texts: TextsOfRun | undefined,
): Landing[] {
  const seen = new Set(observed);
  const unseen = (file: string): boolean => !seen.has(file);
  const kept = earlier.flatMap((landing) => {
    const files = landing.files.filter(unseen);
    const part = partlyIn(landing, unseen);
    if (files.length === 0 && part.partly === undefined) return [];
    const { partly: _part, cases: _cases, ...rest } = landing;
    return [{ ...rest, files, ...part }];
  });
  const part = partlyIn(ranPart, () => true);
  if (observed.length === 0 && part.partly === undefined) return kept;
  const pieces = new Map<string, { readonly machine: Machine | undefined; readonly texts: KeptTexts | undefined; readonly files: string[]; readonly partly: Set<string> }>();
  // Every file of a shard names the one object, so its key is made once.
  const textKeys = new Map<KeptTexts | undefined, string>([[undefined, '']]);
  const pieceOf = (file: string) => {
    const machine = machines?.(file);
    const its = typeof texts === 'function' ? texts(file) : texts;
    const textKey = textKeys.get(its) ?? installKey(its ?? {});
    textKeys.set(its, textKey);
    const key = `${textKey}\n${classKey(machine)}`;
    const piece = pieces.get(key) ?? { machine, texts: its, files: [], partly: new Set<string>() };
    pieces.set(key, piece);
    return piece;
  };
  for (const file of observed) pieceOf(file).files.push(file);
  for (const file of part.partly ?? []) pieceOf(file).partly.add(file);
  return [...kept, ...[...pieces.values()].map(({ machine, texts: its, files, partly }) => ({
    files,
    ...partlyIn(part, (file) => partly.has(file)),
    first: at,
    latest: at,
    runs: 1,
    ...(installed === undefined ? {} : { installed }),
    ...(its === undefined ? {} : { texts: its }),
    ...(machine === undefined ? {} : { machine }),
    ...(storyRun === undefined ? {} : { storyRun }),
  }))];
}

/**
 * The install every landing that finished a file names, when they all name one;
 * `undefined` when one does not know or two differ, which a reader compares
 * from the commit.
 */
function agreedInstall(landings: readonly Landing[]): KeptInstall | undefined {
  let kept: KeptInstall | undefined;
  for (const { files, installed } of landings) {
    if (files.length === 0) continue;
    if (installed === undefined || (kept !== undefined && !sameInstall(kept, installed))) return undefined;
    kept = installed;
  }
  return kept;
}

/** What the landings at one commit say together: the files they finished, and the install they agree on. */
export interface WhatLanded {
  /** Every test file a landing finished, in code-unit order. */
  readonly files: readonly string[];
  /** The install every landing that finished a file names, when they all name one (`agreedInstall`). */
  readonly installed?: KeptInstall;
}

/** What `landings` say together, read off them rather than stored beside them. */
export function whatLanded(landings: readonly Landing[]): WhatLanded {
  const files = [...new Set(landings.flatMap((landing) => landing.files))].sort(codeUnitOrder);
  const installed = agreedInstall(landings);
  return { files, ...(installed === undefined ? {} : { installed }) };
}

/**
 * How long ago a run landed, against `now`, as an answer says it: floored to the unit a reader acts on: minutes in the
 * first hour, hours in the first two days, days after. A time later than `now`
 * is given as itself, since its age would be negative.
 */
export function ago(iso: string, now: number): string {
  const age = now - Date.parse(iso);
  if (age < 0) return `at ${iso}, later than this machine's clock`;
  const minutes = Math.floor(age / 60_000);
  if (minutes < 1) return 'under a minute ago';
  if (minutes < 60) return `${unit(minutes, 'minute')} ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours < 48 ? unit(hours, 'hour') : unit(Math.floor(hours / 24), 'day')} ago`;
}

function unit(of: number, noun: string): string {
  return `${String(of)} ${noun}${of === 1 ? '' : 's'}`;
}
