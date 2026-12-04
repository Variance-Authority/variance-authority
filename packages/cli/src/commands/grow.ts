// compass: variance-authority.reach
/**
 * `variance grow`: before a change, which code in an area its own package's
 * tests run, and which code nothing in its package guards.
 *
 * `growReadings` reads every suite's record over the whole of each asked file,
 * through the record reading `covering` shares (`covering-read.ts`);
 * `growArea` decides what each region licenses, `growRefusal` whether the
 * area licenses nothing, and `citedTests` says where each cited test is
 * declared. This file reads the arguments and calls them. Nothing runs.
 */

import { growArea, type GrowArea } from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { citedTests, growReadings, packagesOf, type GrowTest } from './grow-readings.js';
import { growRefusal } from './grow-text.js';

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
  const unread = refused.map((one) => one.suite);
  const said = growArea(readings, { packages: packagesOf(request.root, readings), functions: request.functions, limit: request.limit, unread });
  const refusal = growRefusal(said, area, readings, records);
  if (refusal !== undefined) throw refusal;
  const { unnamed: _, tests, ...rest } = said;
  return { read, ...rest, tests: citedTests(request.root, tests), refused };
}
