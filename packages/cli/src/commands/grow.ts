// compass: variance-authority.reach
/**
 * `variance grow`: before a change, which code in an area its own package's
 * tests run, and which code nothing in its package guards.
 *
 * `growReadings` reads every suite's record over the whole of each asked file,
 * through the record reading `covering` shares (`covering-read.ts`);
 * `growArea` decides what each region licenses, and `growRefusal` whether the
 * area licenses nothing. This file reads the arguments, calls them, and says
 * where each cited test is declared. Nothing runs.
 */

import { caseBody } from '@variance-authority/sense';
import { growArea, type GrowArea, type GrowTest as AreaTest } from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { DEEP_TESTS, storyCommand } from './evidence-gap.js';
import { growReadings, packagesOf } from './grow-readings.js';
import { growRefusal } from './grow-text.js';

/** An own test of a region to read, where it is declared, and the command that prints what it ran. */
export interface GrowTest extends AreaTest {
  readonly line?: number;
  readonly story: string;
}

export interface Grow extends Omit<GrowArea, 'tests' | 'unnamed'> {
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  readonly tests: readonly GrowTest[];
  /** Suites whose records could not be read, and why. */
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

/** Read the area from every record the question names, and say what each region licenses. */
export async function grow(request: ParsedGrow): Promise<Grow> {
  const { area, readings, read, records, refused } = await growReadings(request);
  const limit = request.limit ?? DEEP_TESTS;
  const functions = request.functions.length === 0 ? {} : { functions: request.functions };
  const said = growArea(readings, { packages: packagesOf(request.root, readings), ...functions, limit, unread: refused.map((one) => one.suite) });
  const refusal = growRefusal(said, area, readings, records);
  if (refusal !== undefined) throw refusal;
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
