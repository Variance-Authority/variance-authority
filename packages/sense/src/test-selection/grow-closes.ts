// compass: variance-authority.reach
/**
 * Whether a test closes an unguarded region `growArea` named (`variance grow
 * --closes`), read from the records alone: nothing runs and nothing is broken.
 *
 * Two records answer: the base the change's record was laid on, and the
 * change's own. The region stands as the base says it, joined to the change's
 * frame, so the answer holds whatever order the change's cases were written,
 * run or claimed in: one an own case entered on the base was guarded before the
 * change, and no test closes it. A region the base holds no row of was
 * unguarded only where the base's commit held no file by its name, the change
 * wrote it since, or a whole run of the suite loaded none of its file; anything
 * else the base does not say is refused, never read as unguarded. Its move says
 * how the claimed case had to end: a red test failed, as its runner reported
 * it, any other passed every attempt, read from
 * the run of each suite that shows it entering, over the text the checkout
 * holds of its footprint. The count after reads the whole record. A verdict
 * carries one reason, the first of the order {@link growCloses} checks.
 */

import { nearest } from '@variance-authority/core/nearest';
import type { CaseBody } from '../journeys.js';
import { failedAttempt, unpassedAttempt } from '../recorded-attempts.js';
import { areaOf, growCounts, type GrowAreaOf, type GrowAsk, type GrowCounts, type GrowReading, type GrowRegion } from './grow-area.js';
import { framesOf } from './grow-rows.js';
import type { CoveringRegion } from './covering-change.js';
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
export type GrowRejection = 'unrecorded' | 'guarded' | 'unexposed' | 'uncited' | 'outside' | 'missed' | 'foreign' | 'stale' | 'unknown' | 'unstable' | 'passing';

/** Accepted or rejected with one reason, the region the id names, and `grow`'s counts before the case and after it. */
export interface GrowVerdict {
  readonly verdict: 'accepted' | 'rejected';
  readonly reason?: GrowRejection;
  readonly id: string;
  readonly test: GrowClaim['test'];
  readonly cites?: GrowClaim['cites'];
  /** The region as the base the change was laid on says it, in the change's lines; for an `unrecorded` case without a base, as the change's record does. */
  readonly region: GrowRegion;
  /** The claimed case's body, when one declares it. */
  readonly body?: ClaimedCase['body'];
  /** How many suites' recorded runs show the case entering the region: the runs its ends are read from. */
  readonly runs: number;
  /** How each attempt ended in the runs that show the case entering, when their records kept them. */
  readonly attempts?: readonly string[];
  /** The first of those runs not over the text the checkout holds: the files it read another text of, or why that is not known; absent when every one was. */
  readonly over?: Exclude<CaseOver, 'held'>;
  /** The area's counts on the base the change was laid on; absent when no base is at hand. */
  readonly before?: GrowCounts;
  readonly after: GrowCounts;
  /** For an `unrecorded` case, the names of its file's recorded cases nearest the one asked: those it is the last segment of, else one a typo away. */
  readonly near?: readonly string[];
}

/** The base each suite's record was laid on: what the area stood at before the change. */
export interface GrowBase {
  /** One reading per suite, of the record its ledger names, each cut's diff given to the change's frame (`toFrame`). */
  readonly readings: readonly GrowReading[];
  /** The suites whose base ran part of the suite: a file it did not load is not known to be unguarded. */
  readonly partial: ReadonlySet<string>;
  /** The asked files git says the change moved, by the path each had at the base's commit. */
  readonly moved: ReadonlyMap<string, string>;
}

/** No base is at hand, so whether the region was unguarded before the change is not known. */
export interface GrowUnbased {
  readonly unbased: true;
}

/** The base is at hand and does not say how the region stood before the change, and why. */
export interface GrowUnplaced {
  readonly unplaced: string;
}

/**
 * The verdict on a claim, or why none is given: `undefined` when no region of the change's record has its id,
 * `{ unbased }` and `{ unplaced }` for a recorded case whose region's standing before the change is not known.
 * `now` is `areaOf(readings, ask)`, the change's area as `grow` read it.
 * The region, its move and the counts before are read from `base` alone, joined to the change's frame, so the
 * answer holds whatever order the change's cases were written, run or claimed in; the counts after, from
 * `readings`. `joined` is `growCallers(now, claim.id)`, read by the caller to place the runs.
 */
export function growCloses(
  readings: readonly GrowReading[], now: GrowAreaOf, base: GrowBase | undefined, ask: GrowAsk, claim: GrowClaim, held: ClaimedCase, joined: GrowCallers,
): GrowVerdict | GrowUnbased | GrowUnplaced | undefined {
  const after = now.regions.get(claim.id) ?? now.parts.get(claim.id);
  if (after === undefined) return undefined;
  // A suite the change could not read is unread on the base too: its base is not read, so a region it holds is unknown there.
  const then = base === undefined ? undefined : areaOf(base.readings, ask, readings);
  const before = then === undefined ? {} : { before: growCounts(then.area) };
  const recorded = held.ends.some((one) => one !== undefined);
  const ends = enteredBy(joined, claim.test).map((at) => held.ends[at]);
  const attempts = ends.some((one) => one?.attempts !== undefined) ? ends.flatMap((one) => one?.attempts ?? []) : undefined;
  const over = ends.map((one) => one?.over ?? UNREAD).find((one) => one !== 'held');
  const say = (region: GrowRegion) => ({
    id: claim.id, test: claim.test, ...(claim.cites === undefined ? {} : { cites: claim.cites }), region,
    ...(held.body === undefined ? {} : { body: held.body }), runs: ends.length, ...(attempts === undefined ? {} : { attempts }),
    ...(over === undefined || ends.length === 0 ? {} : { over }),
    ...before, after: growCounts(now.area),
  });
  if (!recorded) {
    const named = then?.regions.get(claim.id) ?? then?.parts.get(claim.id) ?? after;
    return { verdict: 'rejected', reason: 'unrecorded', ...say(named), near: nearNames(claim.test.name, held.named?.() ?? []) };
  }
  if (base === undefined || then === undefined) return { unbased: true };
  const found = then.regions.get(claim.id) ?? then.parts.get(claim.id);
  // One suite's row does not speak for another's base: a suite whose base did not run the file is not known to have left it unguarded.
  const stood = found === undefined ? written(readings, base, then, ask, joined, claim.id) : found.kind === 'to-read' ? found : unrun(base, joined.file) ?? found;
  if ('unplaced' in stood) return stood;
  // An own case entered it before the change: it was guarded, and no case the change adds closes it.
  if (stood.kind === 'to-read') return { verdict: 'rejected', reason: 'guarded', ...say(stood) };
  if (stood.kind === 'unknown') {
    return { unplaced: `the base's record does not say whether an own case of its package entered ${stood.file} \`${stood.name}\`${stood.reach === undefined ? '' : `: it is ${stood.reach} there`}` };
  }
  const reason = rejection(ask, claim, stood, joined.callers, { body: held.body, ends });
  return reason === undefined ? { verdict: 'accepted', ...say(stood) } : { verdict: 'rejected', reason, ...say(stood) };
}

/**
 * The region with `id`, which no row of the base holds, as it stood before the change: unwalked where the base's
 * commit held no file by its name, or held it and the change wrote every line of the region since, or where a whole
 * run of the suite loaded no line of it, or no case ran any region the change leaves it may have been. Otherwise the base is missing what it would say of the region, and why.
 */
function written(readings: readonly GrowReading[], base: GrowBase, before: GrowAreaOf, ask: GrowAsk, joined: GrowCallers, id: string): GrowRegion | GrowUnplaced {
  const { file, region } = joined;
  const old = base.moved.get(file);
  if (old !== undefined) return { unplaced: `${file} was ${old} at the base's commit, and the base's record is read by the path the area asks` };
  const lines = { start: region.startLine, end: region.endLine };
  for (const [at, reading] of base.readings.entries()) {
    const suite = reading.suite ?? `base ${at + 1}`;
    const change = reading.changes.find((one) => one.file === file);
    // A record made before the file existed holds nothing of it, and nothing could have entered it.
    if (change?.absentAt !== undefined) continue;
    if (change !== undefined && change.regions.length > 0) {
      const ran = before.unsaid.get(id)?.get(at);
      if (ran === true) return { unplaced: `${suite}: the change leaves unsaid which region a case ran on the base is \`${region.name}\` at ${file}:${lines.start}-${lines.end}` };
      // No case ran any region it may have been, so none entered it there.
      if (ran === false) continue;
      const hunks = reading.toFrame?.get(file) ?? [];
      if (!hunks.some((hunk) => hunk.newStart <= lines.start && lines.end < hunk.newStart + hunk.newCount)) {
        return { unplaced: `${suite}: the base's record of ${file} holds no region \`${region.name}\` joins, and the change did not write it` };
      }
      continue;
    }
    const gap = unread(base, suite, file, change);
    if (gap !== undefined) return gap;
  }
  // Read as a region no case entered on the base, in the lines and with the change the frame says it in.
  const frame = readings[framesOf(readings).get(file)!]!;
  const touched = frame.touched?.get(file);
  const unwalked: GrowReading = {
    changes: [{ file, recorded: true, cases: [], regions: [{ ...region, tests: [], passengers: [], stopped: [], overwritten: [] }] }],
    ...(touched === undefined ? {} : { touched: new Map([[file, touched]]) }),
    ...(frame.cut === undefined ? {} : { cut: frame.cut }),
  };
  // A base's row of a file its commit did not hold says the file was absent, not that it went unread.
  const held = base.readings.map((reading) => ({ ...reading, changes: reading.changes.filter((one) => one.file !== file || one.absentAt === undefined) }));
  const then = areaOf([...held, unwalked], ask, readings);
  return then.regions.get(id) ?? then.parts.get(id) ?? { unplaced: `the base's record joins no region of ${file} to \`${region.name}\` as the change's record cuts it` };
}

/** The first suite whose base holds no row of `file` and does not say that no case entered it. */
function unrun(base: GrowBase, file: string): GrowUnplaced | undefined {
  for (const [at, reading] of base.readings.entries()) {
    const change = reading.changes.find((one) => one.file === file);
    if (change?.absentAt !== undefined || (change !== undefined && change.regions.length > 0)) continue;
    const gap = unread(base, reading.suite ?? `base ${at + 1}`, file, change);
    if (gap !== undefined) return gap;
  }
  return undefined;
}

/** Why a suite's base, holding no row of `file`, does not say that no case of it entered the file. */
function unread(base: GrowBase, suite: string, file: string, change: GrowReading['changes'][number] | undefined): GrowUnplaced | undefined {
  if (change?.recorded === true) return { unplaced: `${suite}: the base loaded ${file} without instrumenting it` };
  if (base.partial.has(suite)) return { unplaced: `${suite}: the base ran part of the suite, and not ${file}` };
  return undefined;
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

/**
 * The region with `id` among every row `now` was joined from, guarded or
 * not: its file, the cases the record shows entering it, a loaded one left
 * out, and for each of them, by `declaredCaseKey`, the readings whose own run
 * shows it entering. Absent when no region of the area has that id.
 */
export function growCallers(now: Pick<GrowAreaOf, 'rows'>, id: string): GrowCallers | undefined {
  const row = now.rows.get(id);
  if (row === undefined) return undefined;
  const entered = new Map<string, number[]>();
  for (const test of row.callers) {
    const key = declaredCaseKey(test);
    entered.set(key, [...new Set(row.readings.filter((_, at) => row.records[at]!.tests.some((one) => one.loaded !== true && declaredCaseKey(one) === key)))]);
  }
  return { file: row.file, region: row.region, callers: row.callers, entered };
}

/** The readings whose own run shows `test` entering the region `joined` names, in reading order; none when it is not among its callers. */
export function enteredBy(joined: GrowCallers, test: GrowClaim['test']): readonly number[] {
  return joined.entered.get(declaredCaseKey(test)) ?? [];
}

/** {@link growCallers}'s answer. */
export interface GrowCallers {
  readonly file: string;
  /** The region as the nearest suite's reading says it. */
  readonly region: CoveringRegion;
  readonly callers: readonly ExecutionTest[];
  /** Each caller's readings that show it entering, by `declaredCaseKey`, in reading order. */
  readonly entered: ReadonlyMap<string, readonly number[]>;
}
