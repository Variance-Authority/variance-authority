// compass: variance-authority.reach
/**
 * Whether a test closes an unguarded region `growArea` named (`variance grow
 * --closes`), read from the record alone: nothing runs and nothing is broken.
 *
 * The region is found by its id among every region the record joins, and is
 * read as `grow` named it: without the claimed case and every other own case
 * entering it. Its move there says how the case had to end: a red test failed,
 * any other passed every attempt. Those ends are read from the run of each
 * suite that shows the case entering, never from another suite's run of it.
 * The count before leaves out the claimed case alone, the count after reads
 * the whole record. A verdict carries one reason, the first of the order
 * {@link growCloses} checks.
 */

import { growArea, growCallers, growCounts, type GrowArea, type GrowAsk, type GrowCounts, type GrowReading, type GrowRegion } from './grow-area.js';
import { declaredCaseKey } from './range-state.js';
import type { ExecutionTest } from './reverse.js';

/** The claim: this case, citing this line, closes the region with this id. */
export interface GrowClaim {
  readonly id: string;
  readonly test: { readonly file: string; readonly name: string };
  /** The assertion the case rests on; absent when none was cited. */
  readonly cites?: { readonly file: string; readonly line: number };
}

/** What the checkout and each reading's record say of the claimed case. */
export interface ClaimedCase {
  /** The lines of the `it` that declares it; absent when no body declares it. */
  readonly body?: { readonly line: number; readonly end: number };
  /** How it ended in the run the reading at `at` was read from; `undefined` when that record does not hold it. */
  readonly endsIn: (at: number) => CaseEnds | undefined;
}

/** How one recorded run of a case ended, as its runner said. */
export interface CaseEnds {
  /** Each attempt's end, first first; absent when the record kept none of this case, as it keeps none of a case run once. */
  readonly attempts?: readonly string[];
}

/** Why a claim is rejected: one word per rule, in the order they are checked. */
export type GrowRejection = 'unrecorded' | 'uncited' | 'outside' | 'missed' | 'foreign' | 'unknown' | 'unstable' | 'passing';

/** Accepted or rejected with one reason, the region the id names, and `grow`'s counts before the case and after it. */
export interface GrowVerdict {
  readonly verdict: 'accepted' | 'rejected';
  readonly reason?: GrowRejection;
  readonly id: string;
  readonly test: GrowClaim['test'];
  readonly cites?: GrowClaim['cites'];
  /** The region as the area read without the claimed case names it. */
  readonly region: GrowRegion;
  /** The claimed case's body, when one declares it. */
  readonly body?: ClaimedCase['body'];
  /** How many suites' recorded runs show the case entering the region: the runs its ends are read from. */
  readonly runs: number;
  /** How each attempt ended in the runs that show the case entering, when their records kept them. */
  readonly attempts?: readonly string[];
  readonly before: GrowCounts;
  readonly after: GrowCounts;
}

/**
 * The verdict on `claim`, or `undefined` when no unguarded region of the area
 * has its id. `after` is `growArea(readings, ask)`, read once by the caller.
 */
export function growCloses(readings: readonly GrowReading[], ask: GrowAsk, after: GrowArea, claim: GrowClaim, held: ClaimedCase): GrowVerdict | undefined {
  const joined = growCallers(readings, claim.id);
  if (joined === undefined) return undefined;
  // The region as `grow` named it: no own case entered it then, or it would have had no id. The claimed case
  // and every other own case that enters it now are left out; the counts before leave out the claimed case alone.
  const home = ask.packages.get(joined.file)?.home;
  const key = declaredCaseKey(claim.test);
  const own = new Set([key, ...joined.callers.filter((test) => ask.packages.get(test.file)?.home === home).map(declaredCaseKey)]);
  const named = growArea(readings.map((reading) => withoutCases(reading, own)), ask);
  const region = named.unguarded.find((row) => row.id === claim.id);
  if (region === undefined) return undefined;
  const before = own.size === 1 ? named : growArea(readings.map((reading) => withoutCases(reading, new Set([key]))), ask);
  // The run that proved entry is the one whose ends count: another suite's run of the same case says nothing of this region.
  const ends = (joined.entered.get(key) ?? []).map((at) => held.endsIn(at));
  const recorded = ends.length > 0 || readings.some((_, at) => held.endsIn(at) !== undefined);
  const attempts = ends.some((one) => one?.attempts !== undefined) ? ends.flatMap((one) => one?.attempts ?? []) : undefined;
  const said = {
    id: claim.id, test: claim.test, ...(claim.cites === undefined ? {} : { cites: claim.cites }), region,
    ...(held.body === undefined ? {} : { body: held.body }), runs: ends.length, ...(attempts === undefined ? {} : { attempts }),
    before: growCounts(before), after: growCounts(after),
  };
  const reason = rejection(ask, claim, region, joined.callers, recorded ? { body: held.body, ends } : undefined);
  return reason === undefined ? { verdict: 'accepted', ...said } : { verdict: 'rejected', reason, ...said };
}

function rejection(
  ask: GrowAsk, claim: GrowClaim, region: GrowRegion, callers: readonly ExecutionTest[],
  held: { readonly body: ClaimedCase['body']; readonly ends: readonly (CaseEnds | undefined)[] } | undefined,
): GrowRejection | undefined {
  if (held === undefined) return 'unrecorded';
  if (claim.cites === undefined) return 'uncited';
  const { body } = held;
  if (body === undefined || claim.cites.file !== claim.test.file || claim.cites.line < body.line || claim.cites.line > body.end) return 'outside';
  const key = declaredCaseKey(claim.test);
  if (!callers.some((test) => declaredCaseKey(test) === key)) return 'missed';
  if (ask.packages.get(claim.test.file)?.home !== ask.packages.get(region.file)?.home) return 'foreign';
  // Only a kept attempt carries the runner's word. The case index's `stopped` says a body was cut short, which an expected failure passes with.
  const attempts = held.ends.flatMap((one) => one?.attempts ?? []);
  if (region.move === 'red') {
    if (attempts.includes('passed')) return 'passing';
    return attempts.includes('failed') ? undefined : 'unknown';
  }
  // A pin, or a test of a region the change licenses no move for, holds every attempt of every run that entered.
  if (held.ends.some((one) => one?.attempts === undefined)) return 'unknown';
  return attempts.every((ended) => ended === 'passed') ? undefined : 'unstable';
}

/** A reading as it stood had the cases with `keys` not run. */
function withoutCases(reading: GrowReading, keys: ReadonlySet<string>): GrowReading {
  const other = <Case extends ExecutionTest>(cases: readonly Case[]): readonly Case[] => cases.filter((test) => !keys.has(declaredCaseKey(test)));
  return {
    ...reading,
    changes: reading.changes.map((change) => ({
      ...change,
      cases: other(change.cases),
      regions: change.regions.map((region) => ({
        ...region,
        tests: other(region.tests),
        ...(region.passengers === undefined ? {} : { passengers: other(region.passengers) }),
        ...(region.stopped === undefined ? {} : { stopped: other(region.stopped) }),
        ...(region.overwritten === undefined ? {} : { overwritten: other(region.overwritten) }),
      })),
    })),
  };
}
