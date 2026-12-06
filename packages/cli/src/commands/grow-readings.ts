// compass: variance-authority.reach
/**
 * The readings `variance grow` hands `growArea`: one per suite whose record
 * held the area, each read over every line of each asked file, carrying the
 * lines `--since` changed in that record's numbers, each later cut's diff to
 * the file's frame, and every region's and case's package. Which record a
 * suite reads, how it is fetched and when it is refused are covering's
 * (`covering-read.ts`); git and the manifests are read here; what the readings
 * license is `growArea`'s.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { caseBody } from '@variance-authority/sense';
import {
  framesOf,
  hunksByFile,
  regionCaseFiles,
  type GrowPackage,
  type GrowReading,
  type GrowTest as AreaTest,
  type Hunk,
  type LineRange,
} from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { packageName, packageOf } from '../package-home.js';
import { readIndex, recordedChange } from './covering-ask.js';
import { askEach, missedSaid, recordAt, suitesToRead } from './covering-read.js';
import { changeSince, listedChange, nothingChanged } from './covering-since.js';
import type { StatedChange } from './covering.js';
import { unreadDiff } from './base-diff.js';
import { storyCommand } from './evidence-gap.js';
import { graphOnce, type Graph } from './gap-selection.js';
import { diffSince } from './since.js';
import { recordedOrMainline } from './suite-base.js';

/** A read suite's record: the commit it names, and its files as the record says them. */
export interface GrowRecord {
  readonly from: string;
  /** The commit the record names; absent where it names none. */
  readonly at?: string;
  /** The snapshot beside the record, whose digests name the text each file's rows were cut from; absent where none is. */
  readonly snapshot?: string;
  readonly changed?: readonly { readonly file: string; readonly absentAt?: string }[];
}

export interface GrowReadings {
  /** The files asked: those named, or every file the diff changed. */
  readonly area: readonly string[];
  readonly readings: readonly GrowReading[];
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  /** Each read suite's record, in `read`'s order. */
  readonly records: readonly GrowRecord[];
  /** Suites whose records could not be read, and why. */
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
}

/** What one suite's record says of every line of the asked files. */
interface WholeFiles {
  readonly from: string;
  readonly at?: string;
  readonly snapshot?: string;
  readonly changed: readonly StatedChange[];
}

/** Every line of a file, as a change over the whole of it. */
const WHOLE: readonly LineRange[] = [{ start: 1, end: Number.MAX_SAFE_INTEGER }];

/**
 * One reading per suite the question reads, with `--since`'s changed lines and
 * every cut joined to its file's frame. Refused when no suite's record could be read.
 */
export async function growReadings(request: ParsedGrow): Promise<GrowReadings> {
  const listed = request.since === undefined ? undefined : await listedChange(request.since, request.root);
  if (listed !== undefined && listed.lines.size === 0) throw nothingChanged(request.since!);
  // Every changed file is asked: whether a record holds it is the record's to say, through a built output or not at all.
  const area = request.files.length > 0 ? request.files : [...listed!.lines.keys()].sort(codeUnitOrder);
  const source = {
    command: 'covering' as const,
    root: request.root,
    format: 'json' as const,
    ...(request.suite === undefined ? {} : { suite: request.suite }),
    ...(request.execution === undefined ? {} : { execution: request.execution }),
  };
  const suites = suitesToRead(source);
  const answers = suites === undefined
    ? [{ ...(await wholeFiles(source, area, graphOnce(request.root))), suite: request.suite ?? 'execution' }]
    : await askEach(request.root, suites, (one, graph) => wholeFiles({ ...source, suite: one.name }, area, graph));

  const readings: GrowReading[] = [];
  const read: string[] = [];
  const records: GrowRecord[] = [];
  const refused: { suite: string; reason: string }[] = [];
  const cuts: (string | undefined)[] = [];
  for (const one of answers) {
    if ('reason' in one) {
      refused.push({ suite: one.suite, reason: one.reason });
      continue;
    }
    read.push(one.suite);
    records.push({ from: one.from, ...(one.at === undefined ? {} : { at: one.at }), ...(one.snapshot === undefined ? {} : { snapshot: one.snapshot }), changed: one.changed });
    const touched = listed === undefined ? undefined : await changeSince(listed, request.since!, request.root, one.at);
    cuts.push(one.at);
    readings.push({ changes: one.changed, ...(touched === undefined ? {} : { touched }), ...(one.at === undefined ? {} : { cut: one.at }), suite: one.suite });
  }
  if (read.length === 0) throw new OperatorError(refused.map((one) => `${one.suite}: ${one.reason}`).join('\n'));
  await joinCuts(readings, cuts, request.root);
  return { area, readings, read, records, refused };
}

/**
 * Every region of the asked files in one suite's record, read as a change over
 * every line of them. A refusal says what the mainline answered when no record was held.
 */
async function wholeFiles(
  source: { readonly command: 'covering'; readonly root: string; readonly format: 'json'; readonly suite?: string; readonly execution?: string },
  area: readonly string[],
  graph: Graph,
): Promise<WholeFiles> {
  const found = source.execution === undefined ? await recordedOrMainline(source) : undefined;
  try {
    const { from, record } = await recordAt(source, found);
    const changed = new Map(area.map((file) => [file, WHOLE]));
    const { index } = await readIndex(from, changed);
    const at = record?.at;
    return { from, ...(at === undefined ? {} : { at }), ...(record === undefined ? {} : { snapshot: record.snapshot }), changed: recordedChange({ index }, changed, await graph(), { root: source.root, from, at }) };
  } catch (error) {
    const missed = missedSaid(found);
    if (!(error instanceof OperatorError) || missed === undefined) throw error;
    throw new OperatorError(`${error.message} ${missed}.`, { ...(error.kind === undefined ? {} : { kind: error.kind }), cause: error });
  }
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
 * Every region's file and the file of every case its record names (`regionCaseFiles`), each with its package: own is the
 * same manifest directory (`packageOf`), the rule `covering --in-package`
 * narrows by; the name is only what a reader is shown.
 */
export function packagesOf(root: string, readings: readonly GrowReading[]): ReadonlyMap<string, GrowPackage> {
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
      for (const region of change.regions) for (const file of regionCaseFiles(region)) add(file);
    }
  }
  return packages;
}

/** An own test of a region to read, where it is declared, and the command that prints what it ran. */
export interface GrowTest extends AreaTest {
  readonly line?: number;
  readonly story: string;
}

/**
 * Each cited test with the line its case is declared on, when the file says, and the `variance story` command for it.
 * A case file that is not read — left out and not held, or an LFS pointer — says no line, as one that declares no body does.
 */
export function citedTests(root: string, tests: readonly AreaTest[]): readonly GrowTest[] {
  return tests.map((test) => {
    const body = caseBody(root, test.file, test.name);
    const line = body === null || 'unread' in body ? undefined : body.line;
    return { ...test, ...(line === undefined ? {} : { line }), story: storyCommand(test, root) };
  });
}
