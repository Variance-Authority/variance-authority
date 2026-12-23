// compass: variance-authority.reach
/**
 * `variance grow --closes`: whether a test closes a region `grow` named,
 * read from the records the area was read from, the mainline records their
 * ledgers say each was laid on, and the checkout the test is declared in. The
 * verdict is `growCloses`'s; this file reads the claimed case's ends from each
 * suite's record, whether each run that showed it entering ran over the text
 * the checkout holds of the case's footprint, its body from the checkout, and
 * each suite's base, the mainline record `recordedOrMainline` says its record
 * was laid on, read over the same area, and hands them over as values.
 * Nothing runs.
 */

import { readFileSync } from 'node:fs';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { caseBody } from '@variance-authority/sense/journeys';
import { recordedEnds, recordedNames } from '@variance-authority/sense/recorded';
import {
  enteredBy,
  growCallers,
  growCloses,
  type CaseEnds,
  type ClaimedCase,
  type GrowBase,
  type GrowClaim,
  type GrowVerdict,
} from '@variance-authority/sense/grow';
import { pinnedRecord } from '@variance-authority/sense/mainline';
import type { GrowReading } from '@variance-authority/sense/grow-area';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { caseRanOver } from './case-ran-over.js';
import { readArea } from './grow.js';
import { packagesOf, readingsOf, type GrowReadings, type GrowRecord } from './grow-readings.js';
import { renamedSince } from './since.js';

export interface GrowClosed extends GrowVerdict {
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

/** The verdict on the claim `request.closes` makes, refused when no region of the area has its id or the base does not say how it stood. */
export async function growClosed(request: ParsedGrow & { readonly closes: GrowClaim }): Promise<GrowClosed> {
  const areaRead = await readArea(request);
  const { readings, ask, read, records, refused } = areaRead;
  const { closes } = request;
  const joined = growCallers(areaRead.now, closes.id);
  if (joined === undefined) throw unnamed(closes.id);
  // Each reading's record says whether it holds the case and, where it does, how each attempt ended and which modules its newest run entered.
  const bytes = records.map((record) => readFileSync(record.from));
  const recorded = bytes.map((record) => recordedEnds(record, closes.test.file, closes.test.name));
  // An end counts only from a run over the text the checkout holds of the test file, the region's file and every module the run entered.
  const ends: (CaseEnds | undefined)[] = recorded.map((one) => (one === undefined ? undefined : one.attempts === undefined ? {} : { attempts: one.attempts }));
  for (const at of enteredBy(joined, closes.test)) {
    const one = recorded[at];
    if (one === undefined) continue;
    const files = [...new Set([closes.test.file, joined.file, ...one.files ?? []])].sort(codeUnitOrder);
    ends[at] = { ...ends[at], over: await caseRanOver(request.root, records[at]!, { id: one.id, ...closes.test }, files) };
  }
  const body = caseBody(request.root, closes.test.file, closes.test.name);
  // A case no record holds is refused naming the cases its file does hold, so a name spelled otherwise is read beside them.
  const held: ClaimedCase = { ends, ...(body === null ? {} : { body }), named: () => recordedNames(bytes, closes.test.file) };
  // Each suite's base is the mainline record it was laid on; one suite without one leaves the base unknown.
  const laid = read.map((suite, at) => laidOn(request.root, suite, records[at]!));
  const missing = laid.flatMap((one, at) => ('missing' in one ? [`${read[at]!}: ${one.missing}`] : []));
  const base = missing.length > 0 ? undefined : await baseOf(request, areaRead, laid as readonly Laid[]);
  const packages = base === undefined ? ask.packages : new Map([...packagesOf(request.root, base.readings), ...ask.packages]);
  const verdict = growCloses(readings, areaRead.now, base, { ...ask, packages }, closes, held, joined);
  if (verdict === undefined) throw unnamed(closes.id);
  if ('unbased' in verdict) {
    throw new OperatorError(`${missing.join('\n')}\nSo whether \`${closes.id}\` was unguarded before this change is not known, and no test is said to close it. A suite declared with \`"carry": "share"\` lays a checkout's first record on the mainline's, and the ledger beside it names that record.`);
  }
  if ('unplaced' in verdict) {
    throw new OperatorError(`${verdict.unplaced}.\nSo whether \`${closes.id}\` was unguarded before this change is not known, and no test is said to close it.`);
  }
  return { read, ...verdict, refused };
}

/** A suite's base: the kept mainline record its own was laid on. */
interface Laid {
  readonly suite: string;
  readonly from: string;
  readonly at: string;
  readonly partial: boolean;
}

/** The mainline record `record` was laid on, as `recordedOrMainline` found it, or what is missing for one. */
function laidOn(root: string, suite: string, record: GrowRecord): Laid | { readonly missing: string } {
  if (record.origin === 'primary') return { missing: 'the record read is the primary checkout\'s, and this checkout has none laid on a mainline record' };
  const { pinned } = record;
  if (pinned === undefined) return { missing: 'its record names no mainline record it was laid on' };
  const kept = pinnedRecord(root, suite, pinned);
  if (kept === undefined) return { missing: `the record of ${pinned.mainline} at ${pinned.commit} it was laid on is not kept on this machine` };
  return { suite, from: kept.coverage, at: pinned.commit, partial: pinned.partial === true || kept.partial === true };
}

/** Each suite's base read over the area, joined to the change's frame, with the asked files git says moved since. */
async function baseOf(request: ParsedGrow, read: GrowReadings, laid: readonly Laid[]): Promise<GrowBase> {
  const readings = await readingsOf(request, read, laid);
  return {
    readings,
    partial: new Set(laid.filter((one) => one.partial).map((one) => one.suite)),
    moved: await movedFrom(request.root, readings),
  };
}

/**
 * Each asked file a base's commit held no file by the name of, which git says the change renamed or copied from a
 * path that commit held, with that path: the base's rows of it are under that path, which the area did not ask.
 */
async function movedFrom(root: string, readings: readonly GrowReading[]): Promise<ReadonlyMap<string, string>> {
  const moved = new Map<string, string>();
  const asked = new Map<string, Set<string>>();
  for (const reading of readings) {
    for (const change of reading.changes) {
      if (change.absentAt !== undefined) asked.set(change.absentAt, (asked.get(change.absentAt) ?? new Set()).add(change.file));
    }
  }
  for (const [commit, files] of asked) {
    const renamed = await renamedSince(commit, root);
    // Refused rather than read as nothing moved: a moved file would be read as new, and its region as unguarded.
    if ('unread' in renamed) throw new OperatorError(`git could not list the files moved since \`${commit}\`, so whether the base held ${[...files].sort(codeUnitOrder).join(', ')} under another path is not known: ${renamed.unread}`);
    for (const file of files) if (renamed.has(file)) moved.set(file, renamed.get(file)!);
  }
  return moved;
}

function unnamed(id: string): OperatorError {
  return new OperatorError(`No region of this area has the id \`${id}\`. Ask \`variance grow\` with the same area for the ids it gives.`);
}
