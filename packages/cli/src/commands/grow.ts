// compass: variance-authority.reach
/**
 * `variance grow`: before a change, which code in an area its own package's
 * tests run, and which code nothing in its package guards.
 *
 * Every suite's record is read through `covering`'s reader over the whole of
 * each asked file, so the record each suite reads, how it is fetched, and when
 * it is refused are covering's. `readArea` carries each record's changed
 * lines and cuts and dispatches the refusals, `growArea` decides the rest, and
 * this file says where each cited test is declared. Nothing runs.
 */

import { caseBody } from '@variance-authority/sense';
import type { GrowArea, GrowTest as AreaTest } from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { storyCommand } from './evidence-gap.js';
import { readArea } from './grow-readings.js';

/** An own test of a region to read, where it is declared, and the command that prints what it ran. */
export interface GrowTest extends AreaTest {
  readonly line?: number;
  readonly story: string;
}

/** The area as every record the question names reads it, said region by region. */
export interface Grow extends Omit<GrowArea, 'tests' | 'unnamed'> {
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  readonly tests: readonly GrowTest[];
  /** Suites whose records could not be read, and why. */
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

/** Read the area from every record the question names, and say what each region licenses. */
export async function grow(request: ParsedGrow): Promise<Grow> {
  const { read, refused, said } = await readArea(request);
  const { unnamed: _, tests, ...rest } = said;
  return {
    read,
    ...rest,
    tests: tests.map((test) => {
      const line = caseBody(request.root, test.file, test.name)?.line;
      return { ...test, ...(line === undefined ? {} : { line }), story: storyCommand(test, request.root) };
    }),
    refused,
  };
}
