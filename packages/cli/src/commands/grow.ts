// compass: variance-authority.reach
/**
 * `variance grow`: before a change, which code in an area its own package's
 * tests run, and which code nothing in its package guards.
 *
 * Every suite's record is read through `covering`'s reader over the whole of
 * each asked file, so the record each suite reads, how it is fetched, and when
 * it is refused are covering's. `growArea` decides the rest from those readings;
 * this file only hands it each file's package, where each test is declared, and
 * under `--since` the lines the diff changed in each record's numbers. Nothing runs.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { caseBody, languageOf } from '@variance-authority/sense';
import { growArea, type GrowArea, type GrowReading, type GrowTest as AreaTest } from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { packageName, packageOf } from '../package-home.js';
import { noFunction } from './covering-at.js';
import { changeSince, listedChange, nothingChanged } from './covering-since.js';
import { coveringAnswer, type SuiteAnswer } from './covering-suites.js';
import { DEEP_TESTS, storyCommand } from './evidence-gap.js';

/** An own test of a region to read, with the command that prints what it ran. */
export interface GrowTest extends AreaTest {
  readonly story: string;
}

export interface Grow extends Omit<GrowArea, 'tests' | 'unnamed'> {
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  readonly tests: readonly GrowTest[];
  /** Under `--since`: how many changed files no index parses, so no suite records them; none of them is read. */
  readonly unindexed?: number;
  /** Suites whose records could not be read, and why. */
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

/** Read the area from every record the question names, and say what each region licenses. */
export async function grow(request: ParsedGrow): Promise<Grow> {
  const listed = request.since === undefined ? undefined : await listedChange(request.since, request.root);
  if (listed !== undefined && listed.lines.size === 0) throw nothingChanged(request.since!);
  const changed = request.files.length > 0 ? undefined : [...listed!.lines.keys()].sort(codeUnitOrder);
  // A changed file no index parses is in no suite's record: it is counted, never read as a region.
  const area = changed?.filter((file) => languageOf(file) !== undefined) ?? request.files;
  if (changed !== undefined && area.length === 0) {
    throw new OperatorError(`every file changed since \`${request.since!}\` is one no suite records (${changed.length}): there is no region to read.`);
  }
  const answer = await coveringAnswer({
    command: 'covering',
    root: request.root,
    format: 'json',
    over: area,
    ...(request.suite === undefined ? {} : { suite: request.suite }),
    ...(request.execution === undefined ? {} : { execution: request.execution }),
  });
  const suites: readonly SuiteAnswer[] = 'suites' in answer ? answer.suites : [{ ...answer, suite: request.suite ?? 'execution', kind: 'unit' }];
  const readings: GrowReading[] = [];
  const read: string[] = [];
  const refused: { suite: string; reason: string }[] = [];
  for (const one of suites) {
    if ('reason' in one) {
      refused.push({ suite: one.suite, reason: one.reason });
      continue;
    }
    read.push(one.suite);
    const touched = listed === undefined ? undefined : await changeSince(listed, request.since!, request.root, one.at);
    readings.push({ changes: one.changed ?? [], ...(touched === undefined ? {} : { touched }) });
  }
  if (read.length === 0) throw new OperatorError(refused.map((one) => `${one.suite}: ${one.reason}`).join('\n'));

  const owners = new Map<string | undefined, string>();
  const ownerOf = (file: string): string => {
    const home = packageOf(request.root, file);
    return owners.get(home) ?? owners.set(home, home === undefined ? '.' : packageName(request.root, home)).get(home)!;
  };
  const functions = request.functions.length === 0 ? {} : { functions: request.functions };
  const said = growArea(readings, {
    ownerOf,
    lineOf: (test) => caseBody(request.root, test.file, test.name)?.line,
    ...functions,
    limit: request.limit ?? DEEP_TESTS,
  });
  const [unnamed] = said.unnamed;
  if (unnamed !== undefined) {
    const blocks = readings.flatMap((reading) => reading.changes.flatMap((change) => change.regions));
    throw noFunction(area.join('`, `'), unnamed, { blocks });
  }
  const { unnamed: _, tests, ...rest } = said;
  const unindexed = changed === undefined ? {} : { unindexed: changed.length - area.length };
  return { read, ...rest, tests: tests.map((test) => ({ ...test, story: storyCommand(test) })), ...unindexed, refused };
}
