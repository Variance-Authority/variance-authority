// compass: variance-authority.reach
/**
 * `variance grow --closes`: whether a test closes a region `grow` named,
 * read from the records the area was read from and the checkout the test is
 * declared in. The verdict is `growCloses`'s; this file reads the claimed
 * case's ends from the nearest record that holds it and its body from the
 * checkout. Nothing runs.
 */

import { readFileSync } from 'node:fs';
import { caseBody, recordedEnds } from '@variance-authority/sense';
import { growCloses, type ClaimedCase, type GrowClaim, type GrowVerdict } from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { readArea } from './grow.js';

export interface GrowClosed extends GrowVerdict {
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

/** The verdict on the claim `request.closes` makes, refused when no unguarded region of the area has its id. */
export async function growClosed(request: ParsedGrow & { readonly closes: GrowClaim }): Promise<GrowClosed> {
  const { readings, ask, read, from, refused, said } = await readArea(request);
  const { closes } = request;
  const ends = from.map((record) => recordedEnds(readFileSync(record), closes.test.file, closes.test.name)).find((one) => one !== undefined);
  const body = caseBody(request.root, closes.test.file, closes.test.name);
  const held: ClaimedCase | undefined = ends === undefined ? undefined : { ...ends, ...(body === null ? {} : { body }) };
  const verdict = growCloses(readings, ask, said, closes, held);
  if (verdict === undefined) {
    throw new OperatorError(`No unguarded region of this area has the id \`${closes.id}\`, read without \`${closes.test.name}\`. Ask \`variance grow\` with the same area for the ids it gives.`);
  }
  return { read, ...verdict, refused };
}
