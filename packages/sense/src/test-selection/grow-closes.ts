// compass: variance-authority.reach
/**
 * Whether a test closes an unguarded region `growArea` named (`variance grow
 * --closes`), read from the record alone: nothing runs and nothing is broken.
 *
 * The region is found by its id on the area read without the claimed case,
 * since a recorded own case that entered it leaves it unguarded no more; that
 * reading is the count before, the whole record the count after. The move the
 * region licenses there, red or pin, says how the case had to end. A verdict
 * carries one reason, the first of the order {@link growCloses} checks.
 */

import { regionKey } from './coverage-count.js';
import { growArea, growCounts, growId, type GrowArea, type GrowAsk, type GrowCounts, type GrowReading, type GrowRegion } from './grow-area.js';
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
export type GrowRejection = 'unrecorded' | 'uncited' | 'outside' | 'missed' | 'foreign' | 'unlicensed' | 'unknown' | 'failing' | 'unstable' | 'passing';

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
  const key = declaredCaseKey(claim.test);
  const before = growArea(readings.map((reading) => withoutCase(reading, key)), ask);
  const region = before.unguarded.find((row) => row.id === claim.id);
  if (region === undefined) return undefined;
  const said = {
    id: claim.id, test: claim.test, ...(claim.cites === undefined ? {} : { cites: claim.cites }), region,
    ...(held?.body === undefined ? {} : { body: held.body }), ...(held?.attempts === undefined ? {} : { attempts: held.attempts }),
    before: growCounts(before), after: growCounts(after),
  };
  const reason = rejection(readings, ask, claim, region, held);
  return reason === undefined ? { verdict: 'accepted', ...said } : { verdict: 'rejected', reason, ...said };
}

function rejection(readings: readonly GrowReading[], ask: GrowAsk, claim: GrowClaim, region: GrowRegion, held: ClaimedCase | undefined): GrowRejection | undefined {
  if (held === undefined) return 'unrecorded';
  if (claim.cites === undefined) return 'uncited';
  const { body } = held;
  if (body === undefined || claim.cites.file !== claim.test.file || claim.cites.line < body.line || claim.cites.line > body.end) return 'outside';
  if (!entered(readings, claim)) return 'missed';
  if (ask.packages.get(claim.test.file)?.home !== ask.packages.get(region.file)?.home) return 'foreign';
  if (region.move === 'red') {
    if (held.attempts?.includes('passed') ?? held.failed === false) return 'passing';
    return held.failed === undefined && held.attempts === undefined ? 'unknown' : undefined;
  }
  if (region.move !== 'pin') return 'unlicensed';
  // A pin's stability is every attempt's; a record that kept none cannot say a case was never retried.
  if (held.attempts === undefined) return 'unknown';
  const failed = held.attempts.filter((ended) => ended !== 'passed').length;
  return failed === 0 ? undefined : failed === held.attempts.length ? 'failing' : 'unstable';
}

/** Whether the claimed case called into the region with the claimed id, in any suite's reading. */
function entered(readings: readonly GrowReading[], claim: GrowClaim): boolean {
  const key = declaredCaseKey(claim.test);
  return readings.some(({ changes }) => changes.some((change) => change.regions.some((region) =>
    region.address !== undefined && growId(change.file, regionKey(region.address, region.kind)) === claim.id
    && region.tests.some((test) => test.loaded !== true && declaredCaseKey(test) === key))));
}

/** A reading as it stood had the case with `key` not run. */
function withoutCase(reading: GrowReading, key: string): GrowReading {
  const other = <Case extends ExecutionTest>(cases: readonly Case[]): readonly Case[] => cases.filter((test) => declaredCaseKey(test) !== key);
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
