// compass: variance-authority.reach
/**
 * `variance grow --closes`: whether a test closes a region `grow` named,
 * read from the records the area was read from and the checkout the test is
 * declared in. The verdict is `growCloses`'s; this file reads the claimed
 * case's ends from each suite's record, and its body from the checkout, and
 * hands them over as values. Nothing runs.
 */

import { readFileSync } from 'node:fs';
import { caseBody, recordedEnds } from '@variance-authority/sense';
import { growCloses, type ClaimedCase, type GrowClaim, type GrowVerdict } from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { readArea } from './grow-readings.js';

export interface GrowClosed extends GrowVerdict {
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

/** The verdict on the claim `request.closes` makes, refused when no region of the area has its id. */
export async function growClosed(request: ParsedGrow & { readonly closes: GrowClaim }): Promise<GrowClosed> {
  const { readings, ask, read, records, refused, said } = await readArea(request);
  const { closes } = request;
  // Each reading's record says whether it holds the case and, where it does, how each attempt ended.
  const ends = records.map((record) => recordedEnds(readFileSync(record.from), closes.test.file, closes.test.name));
  const body = caseBody(request.root, closes.test.file, closes.test.name);
  const held: ClaimedCase = { ends, ...(body === null ? {} : { body }) };
  const verdict = growCloses(readings, ask, said, closes, held);
  if (verdict === undefined) {
    throw new OperatorError(`No region of this area has the id \`${closes.id}\`. Ask \`variance grow\` with the same area for the ids it gives.`);
  }
  if ('guarded' in verdict) {
    throw new OperatorError(`\`${closes.id}\` names a region to read without this test: an own test of its package already enters it, so no test closes it.`);
  }
  return { read, ...verdict, refused };
}
