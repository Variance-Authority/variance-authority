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

import { resolve } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { caseBody } from '@variance-authority/sense';
import { listStories, readRoute, storyDirectory } from '@variance-authority/sense/story';
import {
  framesOf,
  hunksByFile,
  readStoryRuns,
  recordDigestAt,
  regionCaseFiles,
  storyRunsOver,
  testPlaces,
  valueFunctions,
  valuesRead,
  type FunctionValues,
  type GrowAreaOf,
  type GrowPackage,
  type GrowReading,
  type SuiteKind,
  type GrowTest as AreaTest,
  type Hunk,
  type LineRange,
  type OwnLayer,
  type RecordOrigin,
  type StoriesHeld,
} from '@variance-authority/sense/test-selection';
import type { ParsedGrow } from '../grow-args.js';
import { OperatorError } from '../exit.js';
import { packageName, packageOf } from '../package-home.js';
import { snapshotHops } from '../snapshot-hops.js';
import { readIndex, recordedChange } from './covering-ask.js';
import { askEach, missedSaid, recordAt, suitesToRead } from './covering-read.js';
import { changeSince, listedChange, nothingChanged, type ListedChange } from './covering-since.js';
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
  /** The snapshot the function reading opened, used to join its runs record. */
  readonly storySnapshot?: string;
  readonly changed?: readonly { readonly file: string; readonly absentAt?: string }[];
  /** Whose record it is, as `recordedOrMainline` found it; absent for one `--execution` named. */
  readonly origin?: RecordOrigin;
  /** The mainline record it was laid on, as `recordedOrMainline` found it; absent when nothing names one. */
  readonly pinned?: NonNullable<OwnLayer['pinned']>;
}

export interface GrowReadings {
  /** The same import graph for the region and distance readings. */
  readonly graph: Graph;
  /** The files asked: those named, or every file the diff changed. */
  readonly area: readonly string[];
  readonly readings: readonly GrowReading[];
  /** The suites whose records were read, nearest first. */
  readonly read: readonly string[];
  /** Each read suite's record, in `read`'s order. */
  readonly records: readonly GrowRecord[];
  /** Suites whose records could not be read, and why. */
  readonly refused: readonly { readonly suite: string; readonly reason: string }[];
  /** Values for a named function or an area, with locality where the snapshots provide it. */
  readonly values: (now: GrowAreaOf, cuts: Parameters<typeof valuesRead>[2]) => Promise<readonly FunctionValues[] | undefined>;
  /** `--since`'s change, read once for every record asked of it; absent when none was named. */
  readonly listed?: ListedChange;
}

/** What one suite's record says of every line of the asked files. */
interface WholeFiles extends GrowRecord {
  readonly changed: readonly StatedChange[];
  readonly tests: NonNullable<GrowReading['tests']>;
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
  const named = request.files.length > 0 ? request.files : [...listed!.lines.keys()].sort(codeUnitOrder);
  const { source, suites } = sourceOf(request);
  const graph = graphOnce(request.root);
  const readFiles: typeof wholeFiles = request.functions.length === 0
    ? wholeFiles
    : (asked, files, shared) => wholeFiles(asked, files, shared, storySnapshotDigest);
  const answers = suites === undefined
    ? [{ ...(await readFiles(source, named, graph)), suite: request.suite ?? 'execution' }]
    : await askEach(request.root, suites, (one, shared) => readFiles({ ...source, suite: one.name }, named, shared), graph);

  const readings: GrowReading[] = [];
  const read: string[] = [];
  const records: GrowRecord[] = [];
  const refused: { suite: string; reason: string }[] = [];
  for (const one of answers) {
    if ('reason' in one) {
      refused.push({ suite: one.suite, reason: one.reason });
      continue;
    }
    read.push(one.suite);
    const { suite: _, tests: __, ...record } = one;
    records.push(record);
    readings.push(await readingOf(one, request, listed, source.kind));
  }
  if (read.length === 0) throw new OperatorError(refused.map((one) => `${one.suite}: ${one.reason}`).join('\n'));
  await joinCuts(readings, request.root);
  return {
    graph, area: named, readings, read, records, refused, ...(listed === undefined ? {} : { listed }),
    values: async (now, cuts) => {
      // A function named reads it, and an area alone every function of it; a change alone reads no values.
      if (now.changed && request.functions.length === 0) return undefined;
      const entries = listStories(request.root);
      const hops = entries.length === 0 || !records.some(({ storySnapshot }) => storySnapshot !== undefined)
        ? undefined : await valueHops({ readings, records, graph, refused }, now);
      return valuesRead(request.root, now, cuts, request.limit, {
        entries,
        // An area reads only what each place said: a whole route per story costs minutes over thousands of functions.
        route: (path) => readRoute(request.root, path, now.changed ? {} : { said: true }),
        hops,
      });
    },
  };
}

async function valueHops(
  { readings, records, graph, refused }: Pick<GrowReadings, 'readings' | 'records' | 'graph' | 'refused'>,
  now: GrowAreaOf,
): Promise<NonNullable<StoriesHeld['hops']>> {
  const files = new Set(valueFunctions(now).map(([, row]) => row.file));
  const measured = [];
  for (const [at, reading] of readings.entries()) {
    const { snapshot, storySnapshot, at: commit } = records[at]!;
    const byFile = new Map<string, ReadonlyMap<string, number | undefined>>();
    let places;
    if (snapshot !== undefined && storySnapshot !== undefined) {
      const runs = storyRunsOver(await readStoryRuns(snapshot), storySnapshot);
      if (runs?.storySnapshot !== undefined) {
        const tests = new Set(reading.changes.flatMap(({ regions }) => regions.flatMap(({ tests }) => tests.map(({ file }) => file))));
        places = testPlaces({ commit, runs, tests: [...tests] }).places;
        const relations = await graph();
        for (const { file, regions } of reading.changes) {
          if (!files.has(file) || regions.length === 0) continue;
          const hops = await snapshotHops(snapshot, { file }, relations).catch(() => undefined);
          if (hops !== undefined) byFile.set(file, hops);
        }
        // Placements and hops must still describe the snapshot that supplied the case record.
        if (storySnapshotDigest(snapshot) !== storySnapshot) {
          places = undefined;
          byFile.clear();
        }
      }
    }
    measured.push({
      ...reading, byFile, ...(snapshot === undefined ? {} : { stories: resolve(storyDirectory(snapshot)) }),
      ...(places === undefined ? {} : { places }),
    });
  }
  return { readings: measured, refused: refused.length > 0 };
}

/** A snapshot that was replaced or could not be opened licenses no story match. */
function storySnapshotDigest(snapshot: string): string | undefined {
  try {
    return recordDigestAt(snapshot);
  } catch {
    return undefined;
  }
}

/**
 * Each suite's record a folder is read from, nearest first, as `growReadings` finds them: the native reader walks
 * them where they lie, so nothing of the area is read here.
 */
export async function scopeRecords(request: ParsedGrow): Promise<{ readonly records: readonly string[]; readonly read: readonly string[]; readonly refused: readonly { readonly suite: string; readonly reason: string }[] }> {
  const { source, suites } = sourceOf(request);
  const answers = suites === undefined
    ? [{ ...(await recordFrom(source)), suite: request.suite ?? 'execution' }]
    : await askEach(request.root, suites, (one) => recordFrom({ ...source, suite: one.name }));
  const records: string[] = [];
  const read: string[] = [];
  const refused: { suite: string; reason: string }[] = [];
  for (const one of answers) {
    if ('reason' in one) refused.push({ suite: one.suite, reason: one.reason });
    else {
      records.push(one.from);
      read.push(one.suite);
    }
  }
  if (read.length === 0) throw new OperatorError(refused.map((one) => `${one.suite}: ${one.reason}`).join('\n'));
  return { records, read, refused };
}

/** A refusal to read a record, with what the mainline answered when no record was held. */
function withMissed(error: unknown, found: Awaited<ReturnType<typeof recordedOrMainline>> | undefined): unknown {
  const missed = missedSaid(found);
  if (!(error instanceof OperatorError) || missed === undefined) return error;
  return new OperatorError(`${error.message} ${missed}.`, { ...(error.kind === undefined ? {} : { kind: error.kind }), cause: error });
}

/** The record source `grow` asks, and the suites it reads, as `covering` reads them. */
function sourceOf(request: ParsedGrow) {
  const source = {
    command: 'covering' as const,
    root: request.root,
    format: 'json' as const,
    ...(request.suite === undefined ? {} : { suite: request.suite }),
    ...(request.execution === undefined ? {} : { execution: request.execution }),
  };
  const { suites, selected } = suitesToRead(source);
  return { source: { ...source, kind: selected?.kind }, suites };
}

/** Where one suite's record lies, refused as `wholeFiles` refuses it. */
async function recordFrom(source: Parameters<typeof wholeFiles>[0]): Promise<{ readonly from: string }> {
  const found = source.execution === undefined ? await recordedOrMainline(source) : undefined;
  try {
    return { from: (await recordAt(source, found)).from };
  } catch (error) {
    throw withMissed(error, found);
  }
}

/**
 * A reading of each base record in `records`, by suite, each over every line of the area `read` asked, carrying
 * `--since`'s change in its numbers and its cut's diff to the checkout's text: the change is every edit since the
 * base's commit, committed or not, so an agent claims before it commits. A claim is accepted only over a run that
 * read the checkout's text of the region's file, so that text is the frame a base is read in.
 */
export async function readingsOf(request: ParsedGrow, read: GrowReadings, records: readonly { readonly suite: string; readonly from: string }[]): Promise<readonly GrowReading[]> {
  const graph = graphOnce(request.root);
  const diffs = new Map<string, Promise<ReadonlyMap<string, readonly Hunk[]>>>();
  const readings: GrowReading[] = [];
  for (const { suite, from } of records) {
    const one = await wholeFiles({ command: 'covering', root: request.root, format: 'json', suite, execution: from }, read.area, graph);
    const reading = await readingOf({ ...one, suite }, request, read.listed);
    const { cut } = reading;
    if (cut === undefined) {
      readings.push(reading);
      continue;
    }
    const diff = await (diffs.get(cut) ?? diffs.set(cut, diffBetween(cut, undefined, request.root)).get(cut)!);
    readings.push({ ...reading, toFrame: new Map(reading.changes.map(({ file }) => [file, diff.get(file) ?? []])) });
  }
  return readings;
}

/** One suite's record as a reading: `--since`'s change in the record's numbers, and the commit it was cut at. */
async function readingOf(one: WholeFiles & { readonly suite: string; readonly kind?: SuiteKind }, request: ParsedGrow, listed: ListedChange | undefined, selected?: SuiteKind): Promise<GrowReading> {
  const touched = listed === undefined ? undefined : await changeSince(listed, request.since!, request.root, one.at);
  const kind = one.kind ?? selected;
  return { changes: one.changed, tests: one.tests, ...(touched === undefined ? {} : { touched }), ...(one.at === undefined ? {} : { cut: one.at }), suite: one.suite, ...(kind === undefined ? {} : { suiteKind: kind }) };
}

/**
 * Every region of the asked files in one suite's record, read as a change over
 * every line of them. A refusal says what the mainline answered when no record was held.
 */
async function wholeFiles(
  source: { readonly command: 'covering'; readonly root: string; readonly format: 'json'; readonly suite?: string; readonly execution?: string },
  named: readonly string[],
  graph: Graph,
  digestSnapshot: (snapshot: string) => string | undefined = () => undefined,
): Promise<WholeFiles> {
  const found = source.execution === undefined ? await recordedOrMainline(source) : undefined;
  try {
    const { from, record } = await recordAt(source, found);
    const storySnapshot = record === undefined ? undefined : digestSnapshot(record.snapshot);
    const changed = new Map(named.map((file) => [file, WHOLE]));
    const { index } = await readIndex(from, changed);
    const at = record?.at;
    const laid = { ...(found?.origin === undefined ? {} : { origin: found.origin }), ...(found?.pinned === undefined ? {} : { pinned: found.pinned }) };
    return {
      from, ...(at === undefined ? {} : { at }), ...(record === undefined ? {} : { snapshot: record.snapshot }), ...laid,
      ...(storySnapshot === undefined ? {} : { storySnapshot }),
      changed: recordedChange({ index }, changed, await graph(), { root: source.root, from, at }),
      tests: index.tests,
    };
  } catch (error) {
    throw withMissed(error, found);
  }
}

/**
 * A file's rows are said in the first reading that recorded it (`framesOf`): every
 * later reading of the file cut at another known commit is given its diff to that
 * reading's text, read once per pair of commits.
 */
async function joinCuts(readings: GrowReading[], root: string): Promise<void> {
  const frames = framesOf(readings);
  const diffs = new Map<string, Promise<ReadonlyMap<string, readonly Hunk[]>>>();
  for (const [at, reading] of readings.entries()) {
    const toFrame = new Map<string, readonly Hunk[]>();
    for (const { file } of reading.changes) {
      const from = reading.cut;
      const to = readings[frames.get(file) ?? at]!.cut;
      if (from === undefined || to === undefined || from === to) continue;
      const diff = diffs.get(`${from}\0${to}`) ?? diffs.set(`${from}\0${to}`, diffBetween(from, to, root)).get(`${from}\0${to}`)!;
      toFrame.set(file, (await diff).get(file) ?? []);
    }
    if (toFrame.size > 0) readings[at] = { ...reading, toFrame };
  }
}

/** Each file's diff from the text at `from` to the text at `to`, or to the checkout's, uncommitted and untracked edits included. */
async function diffBetween(from: string, to: string | undefined, root: string): Promise<ReadonlyMap<string, readonly Hunk[]>> {
  const diff = await diffSince(from, [], from, { cwd: root, unified: 0, ...(to === undefined ? {} : { to }) });
  if (diff === undefined) throw new OperatorError(unreadDiff(to === undefined ? 'The base\'s record' : 'The record', from), { kind: 'undiffed' });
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
