// compass: variance-authority.reach
/**
 * Whether a test closes an unguarded region `growArea` named (`variance grow
 * --closes`), read from the record alone: nothing runs and nothing is broken.
 *
 * The region is found by its id among every region the record joins, and is
 * read as `grow` named it: without the claimed case and every other own case
 * entering it. Its move there says how the case had to end: a red test failed,
 * any other passed every attempt. The count before leaves out the claimed case
 * alone, the count after reads the whole record. A verdict carries one reason,
 * the first of the order {@link growCloses} checks.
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

/** What the record and the checkout say of the claimed case. */
export interface ClaimedCase {
  /** The lines of the `it` that declares it; absent when no body declares it. */
  readonly body?: { readonly line: number; readonly end: number };
  /** How each attempt of it ended in the one run the record holds, first first; absent when the record kept no attempts. */
  readonly attempts?: readonly string[];
  /** Whether its last attempt failed, as the case index's `stopped` says; absent when the record does not say. */
  readonly failed?: boolean;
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
  /** How each attempt ended, when the record kept them. */
  readonly attempts?: readonly string[];
  readonly before: GrowCounts;
  readonly after: GrowCounts;
}

/**
 * The verdict on `claim`, or `undefined` when no unguarded region of the area
 * has its id. `after` is `growArea(readings, ask)`, read once by the caller;
 * `held` is absent when the record holds no such case.
 */
export function growCloses(readings: readonly GrowReading[], ask: GrowAsk, after: GrowArea, claim: GrowClaim, held: ClaimedCase | undefined): GrowVerdict | undefined {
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
  const said = {
    id: claim.id, test: claim.test, ...(claim.cites === undefined ? {} : { cites: claim.cites }), region,
    ...(held?.body === undefined ? {} : { body: held.body }), ...(held?.attempts === undefined ? {} : { attempts: held.attempts }),
    before: growCounts(before), after: growCounts(after),
  };
  const reason = rejection(ask, claim, region, joined.callers, held);
  return reason === undefined ? { verdict: 'accepted', ...said } : { verdict: 'rejected', reason, ...said };
}

function rejection(ask: GrowAsk, claim: GrowClaim, region: GrowRegion, callers: readonly ExecutionTest[], held: ClaimedCase | undefined): GrowRejection | undefined {
  if (held === undefined) return 'unrecorded';
  if (claim.cites === undefined) return 'uncited';
  const { body } = held;
  if (body === undefined || claim.cites.file !== claim.test.file || claim.cites.line < body.line || claim.cites.line > body.end) return 'outside';
  const key = declaredCaseKey(claim.test);
  if (!callers.some((test) => declaredCaseKey(test) === key)) return 'missed';
  if (ask.packages.get(claim.test.file)?.home !== ask.packages.get(region.file)?.home) return 'foreign';
  if (region.move === 'red') {
    if (held.attempts?.includes('passed') ?? held.failed === false) return 'passing';
    return held.failed === true || held.attempts?.includes('failed') === true ? undefined : 'unknown';
  }
  // A pin, or a test of a region the change licenses no move for, holds every attempt; a record that kept none cannot say a case was never retried.
  if (held.attempts === undefined) return 'unknown';
  return held.attempts.every((ended) => ended === 'passed') ? undefined : 'unstable';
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
