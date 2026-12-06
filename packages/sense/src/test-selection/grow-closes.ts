// compass: variance-authority.reach
/**
 * Whether a test closes an unguarded region `growArea` named (`variance grow
 * --closes`), read from the record alone: nothing runs and nothing is broken.
 *
 * The region is found by its id among every region the record joins, and is
 * read in one pass without the claimed case: a region another own case still
 * enters is one to read, and no test closes it. Its move there says how the
 * case had to end: a red test failed, as its runner reported a failure, any
 * other passed every attempt. Those ends are read from the run of each suite
 * that shows the case entering, never from another suite's run of it, and only
 * from a run over the text the checkout holds of every file the case's
 * footprint names: an end over another text says nothing of the code as it is.
 * The count before leaves out the claimed case alone, the count after reads
 * the whole record. A verdict carries one reason, the first of the order
 * {@link growCloses} checks: a case no record holds is refused before the
 * region is judged, since a name that leaves no case out reads every own case in.
 */

import { nearest } from '@variance-authority/core/nearest';
import type { CaseBody } from '../journeys.js';
import { failedAttempt, unpassedAttempt } from '../recorded-attempts.js';
import { areaOf, growCounts, type GrowArea, type GrowAsk, type GrowCounts, type GrowReading, type GrowRegion } from './grow-area.js';
import { growId, joinedRows } from './grow-rows.js';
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
  /** The lines of the `it` that declares it, or why its file is not read; absent when no body can be placed, as for a data-driven case. */
  readonly body?: CaseBody;
  /** How it ended in the run each reading was read from, by reading; `undefined` where that record does not hold it. */
  readonly ends: readonly (CaseEnds | undefined)[];
  /** The names the records hold for cases of the claimed file; called only where no record holds the claimed case. */
  readonly named?: () => readonly string[];
}

/** How one recorded run of a case ended, as its runner said, and over which text. */
export interface CaseEnds {
  /** Each attempt's end, first first; absent when the record kept no section, or its runner reported nothing for the case. */
  readonly attempts?: readonly string[];
  /**
   * Whether the run that last ran the case ran over the text the checkout
   * holds of every file of its footprint (`held`), over another text of the
   * files in `other`, or why that is not known. Absent when it was not read,
   * which counts as not known.
   */
  readonly over?: CaseOver;
}

/** {@link CaseEnds.over}. */
export type CaseOver = 'held' | { readonly other: readonly string[] } | { readonly unknown: string };

/** Why a claim is rejected: one word per rule, in the order they are checked. */
export type GrowRejection = 'unrecorded' | 'unexposed' | 'uncited' | 'outside' | 'missed' | 'foreign' | 'stale' | 'unknown' | 'unstable' | 'passing';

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
  /** The first of those runs not over the text the checkout holds: the files it read another text of, or why that is not known; absent when every one was. */
  readonly over?: Exclude<CaseOver, 'held'>;
  readonly before: GrowCounts;
  readonly after: GrowCounts;
  /** For an `unrecorded` case, the names of its file's recorded cases nearest the one asked: those it is the last segment of, else one a typo away. */
  readonly near?: readonly string[];
}

/** The region the id names is one to read even without the claimed case: an own test already enters it. */
export interface GrowGuarded {
  readonly guarded: GrowRegion;
}

/**
 * The verdict on `claim`, `{ guarded }` when a recorded claimed case leaves
 * another own case entering the region, or `undefined` when no region of the
 * area has its id. `after` is
 * `growArea(readings, ask)`, read once by the caller, and `joined`
 * `growCallers(readings, claim.id)`, which the caller read to place the runs.
 */
export function growCloses(readings: readonly GrowReading[], ask: GrowAsk, after: GrowArea, claim: GrowClaim, held: ClaimedCase, joined: GrowCallers): GrowVerdict | GrowGuarded | undefined {
  // One pass without the claimed case gives the counts before it, and the region with the role and move it has there.
  const key = declaredCaseKey(claim.test);
  const { area: before, regions } = areaOf(readings.map((reading) => withoutCases(reading, new Set([key]))), ask);
  const region = regions.get(claim.id);
  if (region === undefined) return undefined;
  const recorded = held.ends.some((one) => one !== undefined);
  if (recorded && region.kind === 'to-read') return { guarded: region };
  // The run that proved entry is the one whose ends count: another suite's run of the same case says nothing of this region.
  const ends = enteredBy(joined, claim.test).map((at) => held.ends[at]);
  const attempts = ends.some((one) => one?.attempts !== undefined) ? ends.flatMap((one) => one?.attempts ?? []) : undefined;
  const over = ends.map((one) => one?.over ?? UNREAD).find((one) => one !== 'held');
  const said = {
    id: claim.id, test: claim.test, ...(claim.cites === undefined ? {} : { cites: claim.cites }), region,
    ...(held.body === undefined ? {} : { body: held.body }), runs: ends.length, ...(attempts === undefined ? {} : { attempts }),
    ...(over === undefined || ends.length === 0 ? {} : { over }),
    before: growCounts(before), after: growCounts(after),
  };
  if (!recorded) return { verdict: 'rejected', reason: 'unrecorded', ...said, near: nearNames(claim.test.name, held.named?.() ?? []) };
  const reason = rejection(ask, claim, region, joined.callers, { body: held.body, ends });
  return reason === undefined ? { verdict: 'accepted', ...said } : { verdict: 'rejected', reason, ...said };
}

/** The recorded names `asked` is the last `describe > title` segment of, or else the one a typo away from it. */
function nearNames(asked: string, named: readonly string[]): readonly string[] {
  const titled = named.filter((name) => name.endsWith(` > ${asked}`));
  const typo = titled.length === 0 ? nearest(asked, named) : undefined;
  return typo === undefined ? titled : [typo];
}

/** What an entering run whose text was not read says of it. */
const UNREAD = { unknown: 'which text its run ran over was not read' } as const;

function rejection(
  ask: GrowAsk, claim: GrowClaim, region: GrowRegion, callers: readonly ExecutionTest[],
  held: { readonly body: ClaimedCase['body']; readonly ends: readonly (CaseEnds | undefined)[] },
): GrowRejection | undefined {
  // No test can see what a hole does, so no test closes it until the region is exposed.
  if (region.move === 'expose') return 'unexposed';
  // A body that cannot be placed, or a file that is not read, leaves the cited line unchecked, which is no citation the gate can take.
  if (claim.cites === undefined || held.body === undefined || 'unread' in held.body) return 'uncited';
  const { body } = held;
  if (claim.cites.file !== claim.test.file || claim.cites.line < body.line || claim.cites.line > body.end) return 'outside';
  const key = declaredCaseKey(claim.test);
  if (!callers.some((test) => declaredCaseKey(test) === key)) return 'missed';
  if (ask.packages.get(claim.test.file)?.home !== ask.packages.get(region.file)?.home) return 'foreign';
  // Only a run over the text the checkout holds says how the code as it is ends. Only a kept attempt carries the runner's word:
  // the case index's `stopped` says a body was cut short, which an expected failure passes with.
  const fresh = held.ends.filter((one) => one?.over === 'held');
  const stale = held.ends.some((one) => one?.over !== undefined && one.over !== 'held' && 'other' in one.over);
  const attempts = fresh.flatMap((one) => one?.attempts ?? []);
  if (region.move === 'red') {
    if (attempts.includes('passed')) return 'passing';
    // A red test fails as its runner reported it in the last attempt of a run; a skip, a stop or a retry with no row says nothing.
    if (fresh.some((one) => one?.attempts !== undefined && failedAttempt(one.attempts.at(-1)!))) return undefined;
    return stale ? 'stale' : 'unknown';
  }
  // A pin, or a test of a region the change licenses no move for, holds every attempt of every run that entered:
  // one attempt of a fresh run that did not pass settles it, whatever another run kept. A retry with no row did not pass.
  if (attempts.some(unpassedAttempt)) return 'unstable';
  if (stale) return 'stale';
  if (fresh.length < held.ends.length || fresh.some((one) => one?.attempts === undefined)) return 'unknown';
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

/**
 * The region with `id` among every row `growArea` joins, guarded or
 * not: its file, the cases the record shows entering it, a loaded one left
 * out, and for each of them, by `declaredCaseKey`, the readings whose own run
 * shows it entering. Absent when no region of the readings has that id.
 */
export function growCallers(readings: readonly GrowReading[], id: string): GrowCallers | undefined {
  const row = joinedRows(readings).all.find((one) => growId(one.file, one.key) === id);
  if (row === undefined) return undefined;
  const entered = new Map<string, number[]>();
  for (const test of row.callers!) {
    const key = declaredCaseKey(test);
    entered.set(key, [...new Set(row.readings.filter((_, at) => row.records[at]!.tests.some((one) => one.loaded !== true && declaredCaseKey(one) === key)))]);
  }
  return { file: row.file, callers: row.callers!, entered };
}

/** The readings whose own run shows `test` entering the region `joined` names, in reading order; none when it is not among its callers. */
export function enteredBy(joined: GrowCallers, test: GrowClaim['test']): readonly number[] {
  return joined.entered.get(declaredCaseKey(test)) ?? [];
}

/** {@link growCallers}'s answer. */
export interface GrowCallers {
  readonly file: string;
  readonly callers: readonly ExecutionTest[];
  /** Each caller's readings that show it entering, by `declaredCaseKey`, in reading order. */
  readonly entered: ReadonlyMap<string, readonly number[]>;
}
