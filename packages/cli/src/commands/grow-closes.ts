// compass: variance-authority.reach
/**
 * `variance grow --closes`: whether a test closes a region `grow` named,
 * read from the records the area was read from and the checkout the test is
 * declared in. The verdict is `growCloses`'s; this file reads the claimed
 * case's ends from each suite's record, whether each run that showed it
 * entering ran over the text the checkout holds of the case's footprint, and
 * its body from the checkout, and hands them over as values. Nothing runs.
 */

import { readFileSync } from 'node:fs';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { caseBody, recordedEnds, recordedNames } from '@variance-authority/sense';
import { enteredBy, growCallers, growCloses, type CaseEnds, type ClaimedCase, type GrowClaim, type GrowVerdict } from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { caseRanOver } from './case-ran-over.js';
import { readArea } from './grow.js';

export interface GrowClosed extends GrowVerdict {
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

/** The verdict on the claim `request.closes` makes, refused when no region of the area has its id. */
export async function growClosed(request: ParsedGrow & { readonly closes: GrowClaim }): Promise<GrowClosed> {
  const { readings, ask, read, records, refused, said } = await readArea(request);
  const { closes } = request;
  const joined = growCallers(readings, closes.id);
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
  const named = recorded.some((one) => one !== undefined) ? undefined : [...new Set(bytes.flatMap((record) => recordedNames(record, closes.test.file)))].sort(codeUnitOrder);
  const held: ClaimedCase = { ends, ...(body === null ? {} : { body }), ...(named === undefined ? {} : { named }) };
  const verdict = growCloses(readings, ask, said, closes, held, joined);
  if (verdict === undefined) throw unnamed(closes.id);
  if ('guarded' in verdict) {
    throw new OperatorError(`\`${closes.id}\` names a region to read without this test: an own test of its package already enters it, so no test closes it.`);
  }
  return { read, ...verdict, refused };
}

function unnamed(id: string): OperatorError {
  return new OperatorError(`No region of this area has the id \`${id}\`. Ask \`variance grow\` with the same area for the ids it gives.`);
}
