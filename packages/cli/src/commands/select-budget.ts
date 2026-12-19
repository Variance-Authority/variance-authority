// compass: variance-authority.reach
/**
 * `VARIANCE_AUTHORITY_BUDGET`: a ceiling of recorded test time on one run of
 * the selection, which the edit loop sets so it answers in seconds.
 *
 * With no distance asked, the loop widens by what the own tests left: a
 * changed file's own tests — those in its package that enter it — shortest
 * first, then, while changed regions other selected tests entered stay
 * unentered by them, the test entering the most of those, ties to its own
 * package first, then the nearer, then the shorter. A file whose own tests entered every changed region stops
 * there; a file with no own test reaches its nearest tests, however far.
 * Classic coverage guides the order and proves nothing. With a distance asked,
 * the cut is a prefix ordered by containment: own tests, then importers in the
 * package, then those in other packages, nearest first.
 * A readable budget gives the runner the files it admitted. The paths the
 * change edited are admitted outside it, whatever their price and whether or
 * not the runner collected first: the budget bounds the extra verification,
 * never the tests being worked on. Their recorded time is spent first, and the
 * runner keeps what it collects of them. A selection that declined to narrow
 * normally runs whole (ADR-0062). When a local change moves a `before` entry,
 * the wave runs the edited test files and leaves the rest of the suite to CI.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { durationText } from '@variance-authority/core/shard';
import { type SelectionReason, type SuiteTimes, type TestDistance } from '@variance-authority/sense/test-selection';
import { OperatorError } from '../exit.js';
import { packageOf } from '../package-home.js';
import { many } from './prose-counts.js';
import type { SuiteReading, SuiteRequest } from './select-suite.js';
import { topLevel } from './since.js';
import { suiteTimes } from './suite-times.js';

/** The ceiling, in seconds, and whether a leg was asked beside it. */
export interface Budget {
  readonly seconds: number;
  /** A leg was asked: its importers are taken in order after the own tests, not left. */
  readonly asked: boolean;
  /** The asked leg's first hop: a wave past 0 takes none of the edited test files, which are the first wave's. */
  readonly from?: number;
  /** The files the runner collected. */
  readonly collected?: ReadonlySet<string>;
}

/** How many left files the note names before it counts the rest. */
const NAMED = 10;

/** Own tests, importers in their package, importers in other packages, and tests placed by no path. */
type Tier = 0 | 1 | 2 | 3;

interface Candidate {
  readonly test: string;
  readonly tier: Tier;
  readonly hops: number;
  readonly price: number;
}

/**
 * The selection cut to what fits `budget`, by the record's `times`; `home`
 * names the package a repository-relative file is in.
 */
export function withinBudget(
  selection: SuiteReading,
  times: SuiteTimes,
  budget: Budget,
  home: (file: string) => string | undefined,
): SuiteReading {
  const variable = `\`VARIANCE_AUTHORITY_BUDGET=${budget.seconds}\``;
  const unchanged = (why: string): SuiteReading => ({
    ...selection,
    notes: [`${variable} cuts nothing: ${why}`, ...selection.notes],
    reading: { ...selection.reading, notes: [`${variable} cuts nothing: ${why}`, ...selection.reading.notes] },
  });
  if (selection.declined !== undefined) {
    // Only a local seam hands the change on, and only with a `before` reading: its suite runs whole by declaration, not by doubt.
    if (selection.reading.ground !== 'before' || selection.changed === undefined) {
      return unchanged('the selection did not narrow, and a selection that does not narrow skips nothing');
    }
    if ('unread' in times) return unchanged(times.unread);
    if (times.times.size === 0) return unchanged(`${times.recording} holds no test durations to price by`);
    return editedOnly({ ...selection, declined: selection.declined, changed: selection.changed }, times.times, budget);
  }
  // A selection `--local` fell to holds no hops to rank by, and its rung already chose by containment.
  if (selection.reading.fell !== undefined) return unchanged(`the selection fell to the ${selection.reading.fell.rung} \`--local\` chose, which holds no hops to rank by`);
  // The leg leaves a selection on a stale, widened or unread graph uncut and measures no hops; the budget would rank all of it last.
  if (selection.reading.distances === undefined) return unchanged('the leg measured no hops to rank by, and left the selection whole');
  if ('unread' in times) return unchanged(times.unread);
  if (times.times.size === 0) return unchanged(`${times.recording} holds no test durations to price by`);

  const edits = editsOf(selection, budget);
  const known = edits.filter((test) => times.times.has(test));
  const forced = known.reduce((sum, test) => sum + times.times.get(test)!, 0);
  const ceiling = Math.max(0, budget.seconds * 1000 - forced);
  const editing = new Set(edits);
  const candidates = ranked(selection, times.times, home, budget).filter((candidate) => !editing.has(candidate.test));
  const guide = budget.asked ? undefined : guided(selection, candidates, ceiling);
  const order = guide === undefined ? candidates : guide.order;
  const taken: Candidate[] = [];
  const cut: Candidate[] = [];
  let spent = 0;
  for (const candidate of order) {
    const fits = cut.length === 0 && spent + candidate.price <= ceiling;
    if (fits) {
      taken.push(candidate);
      spent += candidate.price;
    } else cut.push(candidate);
  }
  if (guide !== undefined) {
    const chosen = new Set(order);
    cut.push(...candidates.filter((candidate) => !chosen.has(candidate)));
  }
  const total = candidates.reduce((sum, candidate) => sum + candidate.price, 0);
  const ran = `${variable} ran ${taken.length} of ${candidates.length} selected, ${durationText(spent)} of ${durationText(total)} recorded`;
  const entered = [...editNote(edits.length - known.length, known.length, forced, budget), ...(guide === undefined ? [] : guidedNote(guide))];
  // A finite budget admits the change's edits and the files it priced and took.
  // The runner can discover more files than this selection had available to rank.
  const only = new Set([...edits, ...taken.map((candidate) => candidate.test)]);
  const admitted = [...only].sort(codeUnitOrder);
  if (cut.length === 0) {
    const notes = [ran, ...entered];
    return {
      ...selection,
      only,
      notes: [...notes, ...selection.notes],
      reading: { ...selection.reading, only: admitted, notes: [...notes, ...selection.reading.notes] },
    };
  }

  const notes = [
    `${ran}; ${cut.length} ${cut.length === 1 ? 'is' : 'are'} left for CI:`,
    ...cut.slice(0, NAMED).map((candidate) => `  ${candidate.test}, ${durationText(candidate.price)}`),
    ...(cut.length > NAMED ? [`  and ${cut.length - NAMED} more`] : []),
    ...(budget.asked || !cut.some((candidate) => candidate.tier !== 0)
      ? []
      : ['`VARIANCE_AUTHORITY_AT_DISTANCE=0-` takes the rest in order, under the same budget, after the own tests']),
    ...entered,
  ];
  const left = cut.map((candidate) => candidate.test);
  const skip = new Set([...selection.skip, ...left]);
  const all = new Set([...(selection.left ?? []), ...left]);
  return {
    ...selection,
    skip,
    left: all,
    only,
    notes: [...notes, ...selection.notes],
    reading: {
      ...selection.reading,
      skip: [...skip].sort(),
      left: [...all].sort(),
      only: admitted,
      notes: [...notes, ...selection.reading.notes],
    },
  };
}

/**
 * A suite run whole because a local change moved a `before` entry, cut to the
 * files the change edited, intersected with collection when known: every one,
 * whatever the budget, since the budget bounds only what is run beside them.
 * Every other test file of the suite is left for CI, which runs it whole (ADR-0102).
 */
function editedOnly(
  selection: SuiteReading & { readonly declined: string; readonly changed: readonly string[] },
  times: ReadonlyMap<string, number>,
  budget: Budget,
): SuiteReading {
  const variable = `\`VARIANCE_AUTHORITY_BUDGET=${budget.seconds}\``;
  const changed = [...new Set(selection.changed)].filter((file) => budget.collected?.has(file) !== false).sort(codeUnitOrder);
  if ((budget.from ?? 0) > 0) {
    const edited = changed.length;
    const none = `${variable} runs none of the ${edited} file${edited === 1 ? '' : 's'} the change edited, which are the wave from 0 hops'; every other test file of the suite is left for CI, which runs it whole: ${selection.declined}`;
    const { declined: _declined, placing: _placing, ...narrowed } = selection;
    return { ...narrowed, only: new Set(), notes: [none, ...selection.notes], reading: { ...selection.reading, only: [], notes: [none, ...selection.reading.notes] } };
  }
  const timed = changed.filter((file) => times.has(file));
  const spent = timed.reduce((sum, test) => sum + times.get(test)!, 0);
  const untimed = changed.filter((file) => !times.has(file)).sort(codeUnitOrder);
  const ran =
    `${variable} ran the ${timed.length} timed test file${timed.length === 1 ? '' : 's'} the change edited, ${durationText(spent)} recorded` +
    (untimed.length === 0 ? '' : budget.collected === undefined
      ? `; the runner checks ${many(untimed.length, 'untimed path')} for tests`
      : `, and ${untimed.length} it does not time`) +
    `; every other test file of the suite is left for CI, which runs it whole: ${selection.declined}`;
  const notes = [
    ran,
    ...(untimed.length === 0 ? [] : ['untimed, run if this suite collects them:']),
    ...untimed.slice(0, NAMED).map((test) => `  ${test}`),
    ...(untimed.length > NAMED ? [`  and ${untimed.length - NAMED} more`] : []),
  ];
  // A shard placement would add its waves back, and the suite would run whole again.
  const { declined: _declined, placing: _placing, ...narrowed } = selection;
  const only = new Set(changed);
  return {
    ...narrowed,
    only,
    notes: [...notes, ...selection.notes],
    reading: { ...selection.reading, only: [...only].sort(codeUnitOrder), notes: [...notes, ...selection.reading.notes] },
  };
}

/**
 * The paths the change edited that this wave admits outside the budget: none
 * past 0 hops, whose first wave ran them; only those collected, when the
 * runner collected first; only those a shard was placed, when it was. A path
 * that is not a test reaches the runner, which keeps only what it collects.
 */
function editsOf(selection: SuiteReading, budget: Budget): readonly string[] {
  if ((budget.from ?? 0) > 0) return [];
  return [...new Set(selection.changed ?? [])]
    .filter((file) => budget.collected?.has(file) !== false && !selection.skip.has(file) && (selection.only === undefined || selection.only.has(file)))
    .sort(codeUnitOrder);
}

/** What the edits outside the budget cost it: the timed ones first, then those the runner decides are tests. */
function editNote(untimed: number, timed: number, spent: number, budget: Budget): readonly string[] {
  return [
    ...(timed === 0 ? [] : [`${many(timed, 'edited test file')} ${timed === 1 ? 'runs' : 'run'} outside the budget, ${durationText(spent)} recorded and spent first`]),
    ...(untimed === 0 ? [] : [budget.collected === undefined
      ? `the runner checks ${many(untimed, 'untimed edited path')} for tests, outside the budget`
      : `${many(untimed, 'edited test file')} the record does not time ${untimed === 1 ? 'runs' : 'run'} outside the budget`]),
  ];
}

/**
 * The files the selection runs, as far as the record names them, in the order
 * a budget takes them. Not the shard placement in `core/shard`, which balances
 * every file across machines: this picks which fit one, and prices an untimed
 * file at the slowest of its package, so a ceiling stays a ceiling.
 */
function ranked(selection: SuiteReading, times: ReadonlyMap<string, number>, home: (file: string) => string | undefined, budget: Budget): readonly Candidate[] {
  const { collected } = budget;
  const distances = new Map<string, TestDistance>((selection.reading.distances ?? []).map((distance) => [distance.test, distance]));
  const named = new Set([...selection.whole, ...(selection.reading.incomplete ?? []), ...distances.keys()]);
  const runs = [...named].filter((test) =>
    collected?.has(test) !== false && !selection.skip.has(test) && (selection.only === undefined || selection.only.has(test)),
  );

  const slowest = new Map<string | undefined, number>();
  let anywhere = 0;
  for (const [test, ms] of times) {
    const at = home(test);
    slowest.set(at, Math.max(slowest.get(at) ?? 0, ms));
    anywhere = Math.max(anywhere, ms);
  }
  const price = (test: string) => times.get(test) ?? slowest.get(home(test)) ?? anywhere;

  return runs
    .map((test): Candidate => {
      const distance = distances.get(test);
      const hops = distance?.hops;
      return { test, tier: tierOf(test, distance, home), hops: hops ?? Number.MAX_SAFE_INTEGER, price: price(test) };
    })
    // Own tests are taken by recorded duration alone; importers nearest first, then by duration.
    .sort((a, b) => a.tier - b.tier || (a.tier === 0 ? 0 : a.hops - b.hops) || a.price - b.price || codeUnitOrder(a.test, b.test));
}

/** What a budget with no distance asked runs: own tests, then the tests that enter what they left. */
interface Guide {
  /** Every candidate taken, own tests first; each fits the ceiling. */
  readonly order: readonly Candidate[];
  /** Changed regions the selected tests entered, each key a region or a changed file no test entered a region of. */
  readonly regions: number;
  /** Of those, entered by the own tests taken; absent when the selection names no causes to count by. */
  readonly own?: number;
  /** How many wider test files were taken, and the regions they added. */
  readonly added: number;
  readonly adds: number;
  /** Regions some selected test entered that no taken test did: the ceiling left them. */
  readonly left: number;
  /** Tests within two imports the record never saw whole, taken after the fill: what they enter is unknown, not nothing. */
  readonly unread: number;
}

/**
 * The own tests, shortest first, as many as fit `ceiling`; then, while the
 * changed regions they entered leave some that other selected tests entered,
 * the test that fits what is left of the ceiling and enters the most of those
 * — ties to the changed file's package first, then the nearer, then the shorter: classic coverage guides how far the
 * loop widens, so a file whose own tests entered every changed region stops
 * there, and a file with no own test reaches its nearest tests, however far.
 * A test kept by an import or a read stands for the changed file the reason
 * names — an import trail's first file, a read's declaring file — when no test
 * entered a region of that file; a read that recorded its region is that region.
 * Coverage says a test ran the code, never that it checks it.
 */
function guided(selection: SuiteReading, candidates: readonly Candidate[], ceiling: number): Guide {
  const causes = selection.reading.causes;
  const via = new Map((causes ?? []).map((cause) => [cause.test, cause.via]));
  const key = (region: Extract<SelectionReason, { kind: 'region' }>) =>
    `${region.file}:${region.startLine}-${region.endLine} ${region.name} ${region.path}`;
  const regioned = new Set(candidates.flatMap((candidate) => (via.get(candidate.test) ?? []).flatMap((reason) => (reason.kind === 'region' ? [reason.file] : []))));
  const file = (changed: string | undefined): readonly string[] => (changed === undefined || regioned.has(changed) ? [] : [changed]);
  const entered = (test: string): ReadonlySet<string> =>
    new Set(
      (via.get(test) ?? []).flatMap((reason) => {
        switch (reason.kind) {
          case 'region':
            return [key(reason)];
          case 'reader':
            return reason.region === undefined ? file(reason.file) : [key(reason.region)];
          case 'importer':
            return file(reason.trail[0]);
          case 'precondition':
            // A changed setup keeps every test it governs as its own: none of them adds what another left.
            return [];
        }
      }),
    );
  const order: Candidate[] = [];
  const chosen = new Set<Candidate>();
  let spent = 0;
  for (const candidate of candidates.filter((each) => each.tier === 0)) {
    if (spent + candidate.price > ceiling) break;
    order.push(candidate);
    chosen.add(candidate);
    spent += candidate.price;
  }
  const wider = candidates.filter((candidate) => candidate.tier !== 0).map((candidate) => ({ candidate, regions: entered(candidate.test) }));
  const covered = new Set(order.flatMap((candidate) => [...entered(candidate.test)]));
  const all = new Set(candidates.flatMap((candidate) => [...entered(candidate.test)]));
  const gap = new Set([...all].filter((region) => !covered.has(region)));
  const own = covered.size;
  let added = 0;
  while (gap.size > 0) {
    // Candidates come nearest and shortest first, so the first of the widest wins a tie.
    let best: { readonly candidate: Candidate; readonly adds: readonly string[] } | undefined;
    for (const { candidate, regions } of wider) {
      if (chosen.has(candidate) || spent + candidate.price > ceiling) continue;
      const adds = [...regions].filter((region) => gap.has(region));
      if (adds.length > (best?.adds.length ?? 0)) best = { candidate, adds };
    }
    if (best === undefined) break;
    order.push(best.candidate);
    chosen.add(best.candidate);
    spent += best.candidate.price;
    added += 1;
    for (const region of best.adds) gap.delete(region);
  }
  // A test the record never saw whole may enter more than it names: the near ones run as the hops would have run them.
  const incomplete = new Set(selection.reading.incomplete ?? []);
  let unread = 0;
  for (const { candidate } of wider) {
    if (chosen.has(candidate) || !incomplete.has(candidate.test) || candidate.hops > 2 || spent + candidate.price > ceiling) continue;
    order.push(candidate);
    chosen.add(candidate);
    spent += candidate.price;
    unread += 1;
  }
  return { order, regions: all.size, ...(causes === undefined ? {} : { own }), added, adds: all.size - own - gap.size, left: gap.size, unread };
}

/** How many changed regions the own tests entered, how many the wider tests add, and how many the ceiling left unentered. */
function guidedNote(guide: Guide): readonly string[] {
  const unread = guide.unread === 0 ? [] : [`${many(guide.unread, 'test file')} within two imports the record never saw whole ${guide.unread === 1 ? 'runs' : 'run'} as well`];
  if (guide.own === undefined) return ['the selection names no test\'s changed regions, so the budget ran the own tests alone', ...unread];
  if (guide.regions === 0) return unread;
  const line = `own tests entered ${guide.own} of ${guide.regions} changed regions the selected tests entered`;
  const more = guide.added === 0 ? '' : `; ${many(guide.added, 'other test file')} ${guide.added === 1 ? 'enters' : 'enter'} ${guide.adds} more`;
  const left = guide.left === 0 ? '' : `${guide.added === 0 ? ';' : ','} and the budget leaves ${guide.left} unentered`;
  return [`${line}${more}${left}`, ...unread];
}

/**
 * A test's own file, setup or configuration changed (0 hops), or it enters a
 * changed file of its own package — imports it directly, and through no other
 * module it imports (`enters`): own. Otherwise, in that package or another, it
 * is an importer. With no measured path it is placed by none.
 */
function tierOf(test: string, distance: TestDistance | undefined, home: (file: string) => string | undefined): Tier {
  if (distance?.hops === undefined) return 3;
  const at = home(test);
  if (distance.hops === 0 || distance.enters?.some((file) => home(file) === at) === true) return 0;
  return distance.from === undefined || home(distance.from) === at ? 1 : 2;
}

/**
 * The selection `select` answers for `request`, cut to its budget: the
 * changed files' own tests, then the tests entering the changed regions they
 * left, as many as fit; an asked leg is cut by hops instead.
 */
export async function budgetedSuite(
  request: SuiteRequest & { readonly budget: number },
  select: (request: SuiteRequest) => Promise<SuiteReading>,
): Promise<SuiteReading> {
  const { budget, collected, ...unbudgeted } = request;
  const asked = unbudgeted.atDistance !== undefined;
  // The open leg cuts nothing and measures every hop, so which tests are own is decided once, by the tier.
  const selection = await select(asked ? unbudgeted : { ...unbudgeted, atDistance: { from: 0, to: Number.MAX_SAFE_INTEGER, by: 'environment' } });
  const times = await timesOf(unbudgeted);
  const top = (await topLevel(unbudgeted.root)) ?? unbudgeted.root;
  const from = unbudgeted.atDistance?.from;
  return withinBudget(selection, times, {
    seconds: budget, asked,
    ...(from === undefined ? {} : { from }),
    ...(collected === undefined ? {} : { collected: new Set(collected) }),
  }, (file) => packageOf(top, file));
}

/** The record's times, or why there are none: a share that did not answer leaves the loop uncut, and `explain` unpriced, rather than failed. */
export async function timesOf(request: SuiteRequest): Promise<SuiteTimes> {
  try {
    return await suiteTimes({ root: request.root, ...(request.suite === undefined ? {} : { suite: request.suite }), ...(request.beneath === true ? { beneath: true } : {}) });
  } catch (error) {
    if (error instanceof OperatorError) return { unread: error.message };
    throw error;
  }
}
