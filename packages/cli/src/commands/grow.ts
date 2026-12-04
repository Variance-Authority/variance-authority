// compass: variance-authority.reach
/**
 * `variance grow`: before a change, which code in an area its own package's
 * tests run, and which code nothing in its package guards.
 *
 * Every suite's record is read through `covering`'s reader over the whole of
 * each asked file, so the record each suite reads, how it is fetched, and when
 * it is refused are covering's. `growArea` decides the rest from those readings;
 * this file only hands it each file's package and, under `--since`, the lines
 * the diff changed in each record's numbers, then says where each cited test is
 * declared. Nothing runs.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { caseBody } from '@variance-authority/sense';
import {
  framesOf,
  growArea,
  hunksByFile,
  type GrowArea,
  type GrowAsk,
  type GrowPackage,
  type GrowReading,
  type GrowTest as AreaTest,
  type Hunk,
  type LineRange,
} from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { packageName, packageOf } from '../package-home.js';
import { changeSince, listedChange, nothingChanged, outsideRegions } from './covering-since.js';
import { coveringAnswer, type SuiteAnswer } from './covering-suites.js';
import { addedSince, unloadedFile } from './covering-unloaded.js';
import { DEEP_TESTS, storyCommand } from './evidence-gap.js';
import { diffSince } from './since.js';
import { unreadDiff } from './base-diff.js';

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
  /** Under `--since`: per file, the changed lines no region of its record holds, in that record's numbers. Unknown: no region says whether a case runs them. */
  readonly unplaced: readonly { readonly file: string; readonly lines: readonly LineRange[] }[];
}

/** The area as every record the question names reads it, before anything is decided of it. */
export interface AreaRead {
  readonly readings: readonly GrowReading[];
  readonly ask: GrowAsk;
  /** The suites whose records were read, nearest first, and the record each was read from. */
  readonly read: readonly string[];
  readonly from: readonly string[];
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
  /** The area `growArea` says of the whole record; refused as `grow` refuses it. */
  readonly said: GrowArea;
}

/** Read the area from every record the question names, and say what each region licenses. */
export async function grow(request: ParsedGrow): Promise<Grow> {
  const { readings, read, refused, said } = await readArea(request);
  const { unnamed: _, tests, ...rest } = said;
  return {
    read,
    ...rest,
    tests: tests.map((test) => {
      const line = caseBody(request.root, test.file, test.name)?.line;
      return { ...test, ...(line === undefined ? {} : { line }), story: storyCommand(test) };
    }),
    refused,
    unplaced: request.functions.length > 0 ? [] : unplacedOf(readings),
  };
}

/** Every suite's reading of the area the question names, and what `growArea` says of it. */
export async function readArea(request: ParsedGrow): Promise<AreaRead> {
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
  const readings: GrowReading[] = [];
  const read: string[] = [];
  const records: Parameters<typeof unheld>[1][] = [];
  const refused: { suite: string; reason: string }[] = [];
  const cuts: (string | undefined)[] = [];
  for (const one of suites) {
    if ('reason' in one) {
      refused.push({ suite: one.suite, reason: one.reason });
      continue;
    }
    read.push(one.suite);
    records.push({ from: one.from, ...(one.changed === undefined ? {} : { changed: one.changed }) });
    const touched = listed === undefined ? undefined : await changeSince(listed, request.since!, request.root, one.at);
    cuts.push(one.at);
    readings.push({ changes: one.changed ?? [], ...(touched === undefined ? {} : { touched }), ...(one.at === undefined ? {} : { cut: one.at }), suite: one.suite });
  }
  if (read.length === 0) throw new OperatorError(refused.map((one) => `${one.suite}: ${one.reason}`).join('\n'));
  await joinCuts(readings, cuts, request.root);

  const limit = request.limit ?? DEEP_TESTS;
  const functions = request.functions.length === 0 ? {} : { functions: request.functions };
  const ask: GrowAsk = { packages: packagesOf(request.root, readings), ...functions, limit, unread: refused.map((one) => one.suite) };
  const said = growArea(readings, ask);
  if (said.unrecorded.length === area.length) throw unheld(said.unrecorded[0]!, records[0]!);
  if (said.unrecorded.length + said.uninstrumented.length + said.testFiles.length === area.length) {
    throw said.uninstrumented.length > 0 ? uninstrumented(said.uninstrumented[0]!) : testFile(said.testFiles[0]!);
  }
  if (said.unnamed.length > 0) {
    const names = new Set(readings.flatMap((reading) => reading.changes.flatMap((change) => change.regions))
      .filter((region) => region.kind === 'function').map((region) => region.name));
    throw new OperatorError(
      `${said.unnamed.map((name) => `\`${name}\``).join(', ')} is not a recorded function or scope of \`${area.join('`, `')}\`. ` +
        `It has ${names.size === 0 ? 'none' : [...names].sort(codeUnitOrder).join(', ')}. Ask with --file alone to see every region.`,
    );
  }
  return { readings, ask, read, from: records.map((record) => record.from), refused, said };
}

/** Each file's changed lines no region of its frame's record holds, said in that record's numbers, as `covering --since` counts them. */
function unplacedOf(readings: readonly GrowReading[]): Grow['unplaced'] {
  return [...framesOf(readings)].sort(([a], [b]) => codeUnitOrder(a, b)).flatMap(([file, at]) => {
    const reading = readings[at]!;
    const lines = outsideRegions(reading.changes.find((change) => change.file === file)!.regions, reading.touched?.get(file) ?? []);
    return lines.length === 0 ? [] : [{ file, lines }];
  });
}

/**
 * A file's rows are said in the first reading that recorded it (`framesOf`): every
 * later reading of the file cut at another known commit is given its diff to that
 * reading's text, read once per pair of commits.
 */
async function joinCuts(readings: GrowReading[], cuts: readonly (string | undefined)[], root: string): Promise<void> {
  const frames = framesOf(readings);
  const diffs = new Map<string, Promise<ReadonlyMap<string, readonly Hunk[]>>>();
  for (const [at, reading] of readings.entries()) {
    const toFrame = new Map<string, readonly Hunk[]>();
    for (const { file } of reading.changes) {
      const from = cuts[at];
      const to = cuts[frames.get(file) ?? at];
      if (from === undefined || to === undefined || from === to) continue;
      const diff = diffs.get(`${from}\0${to}`) ?? diffs.set(`${from}\0${to}`, diffBetween(from, to, root)).get(`${from}\0${to}`)!;
      toFrame.set(file, (await diff).get(file) ?? []);
    }
    if (toFrame.size > 0) readings[at] = { ...reading, toFrame };
  }
}

/** Each file's diff from the text at `from` to the text at `to`. */
async function diffBetween(from: string, to: string, root: string): Promise<ReadonlyMap<string, readonly Hunk[]>> {
  const diff = await diffSince(from, [], from, { cwd: root, unified: 0, to });
  if (diff === undefined) throw new OperatorError(unreadDiff('The record', from), { kind: 'undiffed' });
  return hunksByFile(diff);
}

/**
 * Every region's file and every case's file, each with its package: own is the
 * same manifest directory (`packageOf`), the rule `covering --in-package`
 * narrows by; the name is only what a reader is shown.
 */
function packagesOf(root: string, readings: readonly GrowReading[]): ReadonlyMap<string, GrowPackage> {
  const named = new Map<string, string>();
  const packages = new Map<string, GrowPackage>();
  const add = (file: string): void => {
    if (packages.has(file)) return;
    const home = packageOf(root, file) ?? '';
    const name = named.get(home) ?? named.set(home, home === '' ? '.' : packageName(root, home)).get(home)!;
    packages.set(file, { home, name });
  };
  for (const reading of readings) {
    for (const change of reading.changes) {
      add(change.file);
      for (const region of change.regions) for (const test of region.tests) add(test.file);
    }
  }
  return packages;
}

/** Every asked file a record holds is a test file: the record holds its cases, and no line of code a test guards. */
function testFile({ file, cases }: Grow['testFiles'][number]): OperatorError {
  return new OperatorError(`\`${file}\` is a test file: the record holds its ${cases} case${cases === 1 ? '' : 's'}, not its lines, so no region of it can be said.`);
}

/** Every asked file a record holds was loaded uninstrumented: no region of the area is measured. */
function uninstrumented(file: string): OperatorError {
  return new OperatorError(
    `\`${file}\` is not instrumented: the run loaded it, and no line of it is recorded, so no region of it can be said.`,
  );
}

/** No record read holds any asked file: refuse as `covering` does, by whether the record predates the file. */
function unheld(file: string, record: { readonly from: string; readonly changed?: readonly { readonly file: string; readonly absentAt?: string }[] }): OperatorError {
  const absentAt = record.changed?.find((change) => change.file === file)?.absentAt;
  return absentAt === undefined ? unloadedFile(file, record.from) : addedSince(file, record.from, absentAt);
}
