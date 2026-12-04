// compass: variance-authority.reach
/**
 * `variance grow`: before a change, which code in an area its own package's
 * tests run, and which code nothing in its package guards.
 *
 * Every suite's record is read through `covering`'s reader over the whole of
 * each asked file, so the record each suite reads, how it is fetched, and when
 * it is refused are covering's. `growReadings` carries each record's changed
 * lines and cuts, `growArea` decides the rest, and this file reads the
 * arguments, dispatches the refusals and says where each cited test is
 * declared. Nothing runs.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { caseBody } from '@variance-authority/sense';
import { growArea, type GrowArea, type GrowTest as AreaTest } from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { listedChange, nothingChanged } from './covering-since.js';
import { coveringAnswer, type SuiteAnswer } from './covering-suites.js';
import { DEEP_TESTS, storyCommand } from './evidence-gap.js';
import { growReadings, packagesOf } from './grow-readings.js';
import { testFile, unheld, uninstrumented, unnamedScopes } from './grow-text.js';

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
  const listed = request.since === undefined ? undefined : await listedChange(request.since, request.root);
  if (listed !== undefined && listed.lines.size === 0) throw nothingChanged(request.since!);
  // Every changed file is asked: whether a record holds it is the record's to say, through a built output or not at all.
  const area = request.files.length > 0 ? request.files : [...listed!.lines.keys()].sort(codeUnitOrder);
  const answer = await coveringAnswer({
    command: 'covering',
    root: request.root,
    format: 'json',
    over: area,
    ...(request.suite === undefined ? {} : { suite: request.suite }),
    ...(request.execution === undefined ? {} : { execution: request.execution }),
  });
  const suites: readonly SuiteAnswer[] = 'suites' in answer ? answer.suites : [{ ...answer, suite: request.suite ?? 'execution', kind: 'unit' }];
  const since = listed === undefined ? undefined : { listed, at: request.since! };
  const { readings, read, records, refused } = await growReadings(suites, since, request.root);
  if (read.length === 0) throw new OperatorError(refused.map((one) => `${one.suite}: ${one.reason}`).join('\n'));

  const limit = request.limit ?? DEEP_TESTS;
  const functions = request.functions.length === 0 ? {} : { functions: request.functions };
  const said = growArea(readings, { packages: packagesOf(request.root, readings), ...functions, limit, unread: refused.map((one) => one.suite) });
  if (said.unrecorded.length === area.length) throw unheld(said.unrecorded[0]!, records[0]!);
  if (said.unrecorded.length + said.uninstrumented.length + said.testFiles.length === area.length) {
    throw said.uninstrumented.length > 0 ? uninstrumented(said.uninstrumented[0]!) : testFile(said.testFiles[0]!);
  }
  if (said.unnamed.length > 0) throw unnamedScopes(said.unnamed, readings, area);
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
