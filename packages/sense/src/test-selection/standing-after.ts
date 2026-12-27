/**
 * Where each test a run did not observe last ran, carried from the runs record
 * the run replaces (`commit-runs.ts`).
 *
 * A guess written here would be read back as a fact at every run after this
 * one. So where no record names the run's base, or a test has no place and the
 * record no `over`, the answer is absent until a run observes every test the
 * snapshot held, which needs no record. A worktree's first record is a copy of
 * the base's (see `seedTestCoverage`), so its first partial run carries the
 * base's `standing` forward, assumed entries included, and leaves it absent
 * when the base had no record to copy.
 */

// compass: variance-authority.reach

import { append } from '@variance-authority/core/append';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { CommitRuns, RecordedTests, StandingEntry } from './commit-runs.js';
import { installKey } from './kept-install.js';
import { partlyIn, partOf } from './landings.js';
import { machineClass } from './machine.js';
import { lastFinished } from './test-places.js';

/**
 * Where each test the snapshot held before this run last ran, this run's own
 * commit included, leaving out the tests `ran` observed, or `undefined` when
 * that is not known: only a `held` record naming `base`, the commit this run
 * was laid over, knows. Each landing is its own stand, so no stand's time is
 * another run's.
 */
export function standingAfter(
  prior: RecordedTests | undefined,
  held: CommitRuns | undefined,
  base: string | undefined,
  ran: readonly string[],
): CommitRuns['standing'] {
  // No snapshot under these probes: the run replaced it, and holds only its own.
  if (prior === undefined) return [];
  const observed = new Set(ran);
  const unobserved = prior.tests.map((test) => test.file).filter((test) => !observed.has(test));
  if (unobserved.length === 0) return [];
  if (base === undefined || held?.commit !== base) return undefined;
  const stands = new Map<string, StandingEntry>();
  const partly = new Map<string, Map<string, readonly string[] | undefined>>();
  const stand = (entry: StandingEntry, part: Pick<StandingEntry, 'partly' | 'cases'>): string => {
    const at = standKey(entry);
    if (!stands.has(at)) stands.set(at, entry);
    const its = partly.get(at) ?? new Map<string, readonly string[] | undefined>();
    for (const file of part.partly ?? []) its.set(file, part.cases?.[file]);
    if (its.size > 0) partly.set(at, its);
    return at;
  };
  // The stand of each run the record holds, in the order `lastFinished` numbers them.
  const runs: string[] = [];
  for (const entry of held.standing ?? []) {
    const { partly: part, cases, ...rest } = entry;
    runs.push(stand({ ...rest, files: [] }, { ...(part === undefined ? {} : { partly: part }), ...(cases === undefined ? {} : { cases }) }));
  }
  // Earliest landing first: the record's own order, then the start it names,
  // then its own landings, which landed after every other. That is not oldest
  // first when a run landed at a commit older than the one before it. A test
  // nothing lists stood at `over`, assumed, where `test:since` read it from.
  const start = held.over === undefined ? undefined : standKey({ commit: held.over, assumed: true });
  if (start !== undefined && !stands.has(start)) stands.set(start, { commit: held.over!, files: [], assumed: true });
  // A test a landing finished stood at `base`, with that landing's time, install
  // and texts. A seeded record's landings are its base's, as they are.
  for (const landing of held.landings) {
    const { storyRun } = landing;
    runs.push(stand({ commit: base, files: [], ...ranOn(landing), ...landedOf(landing), ...(storyRun === undefined ? {} : { storyRun }) }, landing));
  }
  const grouped = new Map<string, string[]>();
  const last = lastFinished(held, unobserved);
  for (const [index, test] of unobserved.entries()) {
    const at = runs[last[index] ?? -1] ?? start;
    if (at === undefined) return undefined;
    append(grouped, at, test);
  }
  // A stand that ran a file in part is kept while the file stands elsewhere
  // unfinished, so a reader can name both.
  const pending = new Set(unobserved);
  return [...stands].flatMap(([at, entry]) => {
    const files = [...new Set(grouped.get(at))].sort(codeUnitOrder);
    const part = partlyIn(partOf(partly.get(at) ?? new Map()), (file) => pending.has(file));
    if (files.length === 0 && part.partly === undefined) return [];
    return [{ ...entry, files, ...part }];
  });
}

/**
 * A stand as one string: its commit, whether it was assumed there, the install,
 * texts and machine it ran on, and when it landed. Those go with the tests, so
 * a stand is compared from what its tests ran on at every select, and two runs
 * at one commit are two stands: one run's time is never another's.
 */
export function standKey(stand: Pick<StandingEntry, 'commit' | 'assumed' | 'installed' | 'texts' | 'measuredOnly' | 'first' | 'latest' | 'machine' | 'storyRun'>): string {
  const installed = stand.installed === undefined ? '' : ` ${installKey(stand.installed)}`;
  const texts = stand.texts === undefined ? '' : ` ${stand.measuredOnly === true ? 'measured ' : ''}texts ${installKey(stand.texts)}`;
  const landed = stand.first === undefined || stand.latest === undefined ? '' : ` landed ${stand.first} ${stand.latest}`;
  const machine = stand.machine === undefined ? '' : ` on ${machineClass(stand.machine)}`;
  const story = stand.storyRun === undefined ? '' : ` story ${stand.storyRun}`;
  return `${stand.assumed === true ? 'assumed' : 'observed'} ${stand.commit}${installed}${texts}${landed}${machine}${story}`;
}

type RanOn = Pick<StandingEntry, 'installed' | 'texts' | 'measuredOnly' | 'machine'>;

/** The install, texts and machine `of` holds, each where it holds one. */
export function ranOn(of: RanOn): RanOn {
  return {
    ...(of.installed === undefined ? {} : { installed: of.installed }),
    ...(of.texts === undefined ? {} : { texts: of.texts }),
    ...(of.measuredOnly === undefined ? {} : { measuredOnly: of.measuredOnly }),
    ...(of.machine === undefined ? {} : { machine: of.machine }),
  };
}

type Landed = Pick<StandingEntry, 'first' | 'latest' | 'runs'>;

/** The landing time `of` holds, or nothing when it holds no first and latest. */
export function landedOf(of: Landed): Landed {
  if (of.first === undefined || of.latest === undefined) return {};
  return { first: of.first, latest: of.latest, ...(of.runs === undefined ? {} : { runs: of.runs }) };
}
