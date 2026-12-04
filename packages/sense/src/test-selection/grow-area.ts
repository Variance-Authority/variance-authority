// compass: variance-authority.reach
/**
 * Before a change: which regions of an area its own package's tests run, and
 * which nothing in its package guards (`variance grow`).
 *
 * Every suite's reading of a region is joined by the address the case index
 * carries it by, and its reach is read once, over the joined record, as every
 * reading across suites is (spec 0063). A region an own test called into is one
 * to read: the record says that test ran it, never that it checks what the
 * region does. Every other region is unguarded and keeps the word the record
 * has for it. A part the record says the same of as the region around it is
 * read as part of that region (`outermostOf`); one it says otherwise of keeps a
 * row. Nothing here reads a file: the caller names each file's package, and
 * says where each cited case is declared once this answers.
 */

import { digestString } from '../digest.js';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { regionKey } from './coverage-count.js';
import { declaredCaseKey, joinedRecord, outermostOf, reachOf, regionRecord, type Reach, type ReachRecord } from './range-state.js';
import { functionsUnder, regionsUnder } from './source-target.js';
import type { LineRange } from './diff-lines.js';
import { unheldLines, type CoveringChange, type CoveringRegion } from './covering-change.js';
import { nearerTest, type CoveringTest, type ExecutionBlock, type ExecutionTest } from './reverse.js';
import { matchedThrough } from './case-motion.js';
import type { Hunk } from './placed.js';

/** What the record says of a region, for the reader deciding which test to write; the unguarded kinds keep the word {@link Reach} has. */
export type GrowKind = 'to-read' | 'foreign-only' | 'loaded-only' | 'unknown' | 'unwalked';
/** Where a region stands to the change: in it, sharing a case with it, or only in the asked files. */
export type GrowRole = 'touched' | 'neighbour' | 'area';
/** The test an unguarded region licenses: `red` fails before the change, `pin` passes now and keeps what it does. */
export type GrowMove = 'red' | 'pin' | 'none';

/** One suite's reading of the area. */
export interface GrowReading {
  /** Every region of the asked files, each with its address, as `coveringChange` reads it. */
  readonly changes: readonly CoveringChange[];
  /** Under a change: the lines it changed, in this record's numbers. */
  readonly touched?: ReadonlyMap<string, readonly LineRange[]>;
  /**
   * Each file this record cut at another commit than the reading that frames
   * the file ({@link framesOf}), with its diff from this record's text to that
   * reading's. Its regions are then joined through the diff (`matchedThrough`),
   * not by address, which an edit between the two cuts can give to another
   * region. A file it leaves out was cut at the same commit, or at one that is
   * not known, and is joined by address.
   */
  readonly toFrame?: ReadonlyMap<string, readonly Hunk[]>;
  /**
   * The commit this record was cut at, when known. A region of it the diff
   * carries to none of the frame's is joined by its address with the same
   * region of every other reading cut at this commit, as one cut's are.
   */
  readonly cut?: string;
  /** The suite this record is of, named where a region it measured no line of is said unknown. */
  readonly suite?: string;
}

/** A file's package: the manifest directory that decides whose case is own, and the name a reader is shown. */
export interface GrowPackage {
  readonly home: string;
  readonly name: string;
}

/** What the area is asked about, apart from the readings: whose package each file is, the scope, and the row limit. */
export interface GrowAsk {
  /** The package of every region's file and every case's file. */
  readonly packages: ReadonlyMap<string, GrowPackage>;
  /** `--function`: the scopes the change is in, each owning the regions under it. Absent: what the readings' change touched, or every region. */
  readonly functions?: readonly string[];
  /** How many own tests a region to read names. */
  readonly limit: number;
  /**
   * The suites asked about whose records were not read: their cases may run any region the records read leave
   * without an own test. A suite that loaded a file without instrumenting it is unread for that file too.
   */
  readonly unread?: readonly string[];
}

/** One row of the area: a region, or a region with the parts the record says the same of folded into it. */
export interface GrowRegion {
  /** For an unguarded region: its file and address, hashed, so it holds between runs on unchanged code. */
  readonly id?: string;
  readonly kind: GrowKind;
  /** For an unguarded region the record says more of than its kind: `loaded`, `hole` (a case stopped before it), `overwritten`, `unknown`. */
  readonly reach?: Reach;
  readonly file: string;
  readonly name: string;
  /** `module`, `function`, `branch` or another kind of code region, as the record names it. */
  readonly region: string;
  readonly startLine: number;
  readonly endLine: number;
  /** The name of the region's package. */
  readonly package: string;
  readonly role: GrowRole;
  readonly move?: GrowMove;
  /** The cases of other packages that called into it, and their test files. */
  readonly foreign: { readonly files: number; readonly cases: number };
  /** The regions inside it the record says the same of, read as part of it. */
  readonly branches: number;
  /**
   * For a region the records read leave without an own test, while a suite asked about measured no line of
   * its file, not read or loading it uninstrumented: those suites, and what the records read say of it. Its
   * kind is then `unknown`.
   */
  readonly unread?: { readonly suites: readonly string[]; readonly kind: Exclude<GrowKind, 'to-read'> };
  /** For a region to read: how many of its own package's cases called into it. */
  readonly own?: number;
  /** For a region to read: the refs of the first `limit` of those cases, nearest test file first, then the file with the most of them, in {@link GrowArea.tests}. */
  readonly tests?: readonly string[];
}

/** A case a region to read cites. */
export interface GrowTest {
  /** `t1`, `t2`, ...: what a region's `tests` cite. */
  readonly ref: string;
  readonly file: string;
  readonly name: string;
}

/** The area as `variance grow` says it: the unguarded regions, the regions to read, and the cases they cite. */
export interface GrowArea {
  /** Ranked: a touched package first, then touched before neighbour before the rest, then the most foreign traffic, then the most parts; a region whose reach is not known after every known one. A hole is unwalked, its reach kept. */
  readonly unguarded: readonly GrowRegion[];
  readonly toRead: readonly GrowRegion[];
  /** Every case a region to read cites, once, in the order the regions first cite them, a neighbour's after every other row's. */
  readonly tests: readonly GrowTest[];
  /** Asked files no reading recorded and none declares cases in: nothing is known of them. */
  readonly unrecorded: readonly string[];
  /** Asked files a run loaded without instrumenting them: recorded with no region, so no line of them is measured. */
  readonly uninstrumented: readonly string[];
  /** Asked test files: a record declares their cases and measured no line of them. A test file is not code a test guards, so it has no row. */
  readonly testFiles: readonly { readonly file: string; readonly cases: number }[];
  /**
   * Per file, the changed lines no region of its frame's record holds, in that record's numbers: the record cannot
   * say whether a case runs them. None under `functions`, whose scopes hold no line outside every region.
   */
  readonly unplaced: readonly { readonly file: string; readonly lines: readonly LineRange[] }[];
  /** Under `functions`: the scopes no function of the area is under. */
  readonly unnamed: readonly string[];
}

/** One region, every suite's reading of it joined. */
interface Row {
  readonly file: string;
  /** The key {@link regionKey} joins it by. */
  readonly key: string;
  /** The nearest suite's reading, whose lines and name the row is said in. */
  readonly region: CoveringRegion;
  readonly records: ReachRecord[];
  /** The reading each of {@link records} came from, by its index in the readings. */
  readonly readings: number[];
  touched: boolean;
  /** {@link records} joined. */
  record?: ReachRecord;
  reach?: Reach;
  /** The cases that called in, each at its nearest crossing in any suite. */
  callers?: readonly CoveringTest[];
  kind?: GrowKind;
}

/** How many rows of each kind an area holds, and how many in all: the line `grow` ends on. */
export type GrowCounts = { readonly regions: number } & Readonly<Record<GrowKind, number>>;

/** Every kind, in the order `grow` counts them. */
export const GROW_KINDS: readonly GrowKind[] = ['to-read', 'foreign-only', 'loaded-only', 'unknown', 'unwalked'];

const ROLES: readonly GrowRole[] = ['touched', 'neighbour', 'area'];
const NO_PACKAGE: GrowPackage = { home: '', name: '.' };

/** The readings of every suite, nearest first, as the regions to read and the regions nothing in their package guards. */
export function growArea(readings: readonly GrowReading[], ask: GrowAsk): GrowArea {
  return areaOf(readings, ask).area;
}

/**
 * {@link growArea}, and every region it says, guarded or not, by the id
 * {@link growId} gives its row: the role a region to read has is not output,
 * and `grow --closes` reads it here.
 */
export function areaOf(readings: readonly GrowReading[], ask: GrowAsk): { readonly area: GrowArea; readonly regions: ReadonlyMap<string, GrowRegion> } {
  const packageOf = (file: string): GrowPackage => ask.packages.get(file) ?? NO_PACKAGE;
  const own = (test: ExecutionTest, file: string): boolean => packageOf(test.file).home === packageOf(file).home;
  const { all, recorded, files, measured, frames } = joinedRows(readings);
  for (const row of all) Object.assign(row, standingOf(row.record!, row, own));
  const unnamed = touch(all, readings.some((reading) => reading.touched !== undefined), ask.functions);

  // A part folds into the region around it in its file when the record says the same of both: the same kind and
  // the same reach word, so a hole never folds into a region nobody could have reached, nor the reverse. A function
  // is always a row: its reach is read with its own name, which its branches and loops carry and a nested function
  // does not, so nothing folds across a function. A module is the file's top level, never around a function.
  const into = new Map<Row, Row[]>();
  const kept = [...groupBy(all, (row) => row.file).values()].flatMap((inFile) => [
    ...inFile.filter((row) => row.region.kind === 'module'),
    ...outermostOf(
      inFile.filter((row) => row.region.kind !== 'module').map((row) => ({ row, kind: row.region.kind, startLine: row.region.startLine, endLine: row.region.endLine, reach: `${row.kind!}\0${row.reach!}\0${row.region.name}` })),
      (part, scope) => into.set(scope.row, [...(into.get(scope.row) ?? []), part.row]),
    ).map(({ row }) => row),
  ]);
  const touchedRow = (row: Row) => row.touched || (into.get(row) ?? []).some((part) => part.touched);
  const cases = new Set(all.filter((row) => row.touched).flatMap((row) => row.callers!.map(declaredCaseKey)));
  const homes = new Set(kept.filter(touchedRow).map((row) => packageOf(row.file).home));

  const unreadOf = (file: string): readonly string[] => [...new Set([
    ...ask.unread ?? [],
    // A record that measured no line of the file, or was made before the file existed, read none of it.
    ...readings.flatMap((reading, at) => reading.changes.some((change) => change.file === file && ((change.recorded && change.regions.length === 0) || change.absentAt !== undefined))
      ? [reading.suite ?? `reading ${at + 1}`] : []),
  ])];
  const regions = new Map<string, GrowRegion>();
  const said = kept.map((row) => {
    const role: GrowRole = touchedRow(row) ? 'touched' : row.callers!.some((test) => cases.has(declaredCaseKey(test))) ? 'neighbour' : 'area';
    const foreign = row.callers!.filter((test) => !own(test, row.file));
    const base = {
      kind: row.kind!, file: row.file, name: row.region.name, region: row.region.kind, startLine: row.region.startLine, endLine: row.region.endLine,
      package: packageOf(row.file).name, role, foreign: { files: new Set(foreign.map((test) => test.file)).size, cases: foreign.length }, branches: into.get(row)?.length ?? 0,
    };
    if (row.kind === 'to-read') {
      const mine = row.callers!.filter((test) => own(test, row.file));
      regions.set(growId(row.file, row.key), { ...base, own: mine.length });
      return { region: { ...base, own: mine.length }, home: false, cited: takersFirst(byNearestFile(mine), into.get(row) ?? []).slice(0, ask.limit) };
    }
    // A suite that measured no line of the file may run what the records read do not: absent is not empty.
    const suites = unreadOf(row.file);
    const unread = suites.length === 0 ? {} : { kind: 'unknown' as const, unread: { suites, kind: row.kind as Exclude<GrowKind, 'to-read'> } };
    const region: GrowRegion = {
      id: growId(row.file, row.key), ...base, ...unread,
      ...(row.reach === 'entered' || row.reach === 'unwalked' ? {} : { reach: row.reach! }),
      move: role === 'touched' ? 'red' : role === 'neighbour' ? 'pin' : 'none',
    };
    regions.set(region.id!, region);
    return { region, home: homes.has(packageOf(row.file).home), cited: [] };
  });

  const unguarded = said.filter((one) => one.region.kind !== 'to-read').sort((a, b) =>
    Number(a.region.kind === 'unknown') - Number(b.region.kind === 'unknown') || Number(b.home) - Number(a.home)
    || ROLES.indexOf(a.region.role) - ROLES.indexOf(b.region.role)
    || b.region.foreign.files - a.region.foreign.files || b.region.foreign.cases - a.region.foreign.cases
    || b.region.branches - a.region.branches || codeUnitOrder(a.region.file, b.region.file) || a.region.startLine - b.region.startLine);
  const toRead = said.filter((one) => one.region.kind === 'to-read').sort((a, b) =>
    ROLES.indexOf(a.region.role) - ROLES.indexOf(b.region.role) || codeUnitOrder(a.region.file, b.region.file) || a.region.startLine - b.region.startLine);
  const tests = new Map<string, GrowTest>();
  const cite = (test: ExecutionTest): string => {
    const known = tests.get(declaredCaseKey(test));
    if (known !== undefined) return known.ref;
    const ref = `t${tests.size + 1}`;
    tests.set(declaredCaseKey(test), { ref, file: test.file, name: test.name });
    return ref;
  };
  // A neighbour to read cites last: a reader that leaves its refs out reads t1, t2, ... with no gap.
  const refs = new Map(toRead.map((one) => [one, [] as string[]]));
  for (const one of [...toRead.filter((row) => row.region.role !== 'neighbour'), ...toRead.filter((row) => row.region.role === 'neighbour')]) {
    refs.set(one, one.cited.map(cite));
  }
  // A file a record declares cases in, each case once however many suites name it.
  const cased = new Map<string, Set<string>>();
  for (const { changes } of readings) {
    for (const change of changes) {
      for (const test of change.cases) {
        let named = cased.get(change.file);
        if (named === undefined) cased.set(change.file, (named = new Set()));
        named.add(`${test.file}\0${test.name}`);
      }
    }
  }
  const area: GrowArea = {
    unguarded: unguarded.map((one) => one.region),
    toRead: toRead.map((one) => ({ ...one.region, tests: refs.get(one)! })),
    tests: [...tests.values()],
    unrecorded: files.filter((file) => !recorded.has(file)).sort(codeUnitOrder),
    uninstrumented: files.filter((file) => !cased.has(file) && readings.some((reading) => reading.changes.some((change) => change.file === file && change.recorded)) && !measured.has(file)).sort(codeUnitOrder),
    unplaced: ask.functions === undefined ? unplacedOf(readings, frames) : [],
    testFiles: [...cased.keys()].filter((file) => !measured.has(file)).sort(codeUnitOrder).map((file) => ({ file, cases: cased.get(file)!.size })),
    unnamed,
  };
  return { area, regions };
}

/**
 * The region with `id` among every row {@link growArea} joins, guarded or
 * not: its file, the cases the record shows entering it, a loaded one left
 * out, and for each of them, by `declaredCaseKey`, the readings whose own run
 * shows it entering. Absent when no region of the readings has that id.
 */
export function growCallers(readings: readonly GrowReading[], id: string): GrowCallers | undefined {
  const row = joinedRows(readings).all.find((one) => growId(one.file, one.key) === id);
  if (row === undefined) return undefined;
  const entered = new Map<string, number[]>();
  for (const test of row.callers!) {
    const key = declaredCaseKey(test);
    entered.set(key, [...new Set(row.readings.filter((_, at) => row.records[at]!.tests.some((one) => one.loaded !== true && declaredCaseKey(one) === key)))]);
  }
  return { file: row.file, callers: row.callers!, entered };
}

/** {@link growCallers}'s answer. */
export interface GrowCallers {
  readonly file: string;
  readonly callers: readonly ExecutionTest[];
  /** Each caller's readings that show it entering, by `declaredCaseKey`, in reading order. */
  readonly entered: ReadonlyMap<string, readonly number[]>;
}

/** Every suite's reading of each region joined into one row in the reading {@link framesOf} gives its file: by address in one cut, through the diff (`toFrame`) across two. */
function joinedRows(readings: readonly GrowReading[]): { readonly all: readonly Row[]; readonly recorded: ReadonlySet<string>; readonly files: readonly string[]; readonly measured: ReadonlySet<string>; readonly frames: ReadonlyMap<string, number> } {
  const rows = new Map<string, Row>();
  const recorded = new Set<string>();
  const files: string[] = [];
  const frames = framesOf(readings);
  const measured = new Set<string>();
  for (const [at, { changes, touched, toFrame, cut }] of readings.entries()) {
    for (const change of changes) {
      if (!files.includes(change.file)) files.push(change.file);
      if (change.recorded || change.cases.length > 0) recorded.add(change.file);
      if (change.regions.length > 0) measured.add(change.file);
      const lines = touched?.get(change.file) ?? [];
      const functions = change.regions.filter((region) => region.kind === 'function');
      const framed = frames.get(change.file);
      const hunks = framed === undefined || framed === at ? undefined : toFrame?.get(change.file);
      const keyOf = hunks === undefined ? undefined : framedKeys(change.regions, readings[framed!]!.changes.find((one) => one.file === change.file)!.regions, hunks, cut ?? `${at}`);
      for (const region of change.regions) {
        if (region.address === undefined) throw new Error(`growArea joins regions by address: read \`${change.file}\` with \`coveringChange\`'s \`addresses\``);
        const key = keyOf?.get(region) ?? regionKey(region.address, region.kind);
        let row = rows.get(`${change.file}\0${key}`);
        if (row === undefined) rows.set(`${change.file}\0${key}`, (row = { file: change.file, key, region, records: [], readings: [], touched: false }));
        row.records.push(regionRecord(region));
        row.readings.push(at);
        if (lines.some((range) => changedIn(range, region, functions.filter((inner) => nestedIn(inner, region))))) row.touched = true;
      }
    }
  }
  const all = [...rows.values()];
  for (const row of all) {
    const record = joinedRecord(row.records);
    row.record = record;
    row.callers = nearestCallers(row.records, record.tests.filter((test) => test.loaded !== true));
  }
  return { all, recorded, files, measured, frames };
}

/** The rows of `area` counted by kind. */
export function growCounts(area: Pick<GrowArea, 'unguarded' | 'toRead'>): GrowCounts {
  const all = [...area.unguarded, ...area.toRead];
  return { regions: all.length, ...Object.fromEntries(GROW_KINDS.map((kind) => [kind, all.filter((region) => region.kind === kind).length])) } as GrowCounts;
}

/** A region's id: its file and the key {@link regionKey} joins it by, hashed, so it holds between runs on unchanged code. */
export function growId(file: string, key: string): string {
  return digestString(`${file}\0${key}`).replace(/^[^:]*:/u, '').slice(0, 10);
}

/**
 * The test file of every case a region's record names (callers, passengers, cases that stopped before it and
 * cases that ran it overwritten): each one `growArea` may ask the package of, so a caller hands it them all.
 */
export function regionCaseFiles(region: CoveringRegion): readonly string[] {
  return [...region.tests, ...region.passengers ?? [], ...region.stopped ?? [], ...region.overwritten ?? []].map((test) => test.file);
}

/**
 * The reading each file's rows are said in: the first, nearest, reading that
 * recorded a region of the file; one that loaded it uninstrumented holds none. A later reading of it joins that one's regions, by address
 * or through its diff to that reading's text.
 */
export function framesOf(readings: readonly Pick<GrowReading, 'changes'>[]): ReadonlyMap<string, number> {
  const frames = new Map<string, number>();
  for (const [at, { changes }] of readings.entries()) {
    for (const change of changes) if (change.regions.length > 0 && !frames.has(change.file)) frames.set(change.file, at);
  }
  return frames;
}

/** Each file's changed lines no region of its frame's record holds, as `covering --since` counts them. */
function unplacedOf(readings: readonly GrowReading[], frames: ReadonlyMap<string, number>): GrowArea['unplaced'] {
  return [...frames].sort(([a], [b]) => codeUnitOrder(a, b)).flatMap(([file, at]) => {
    const reading = readings[at]!;
    const lines = unheldLines(reading.changes.find((change) => change.file === file)!.regions, reading.touched?.get(file) ?? []);
    return lines.length === 0 ? [] : [{ file, lines }];
  });
}

/**
 * A region's reach and kind. Only foreign cases entering it is `foreign-only` while the record knows no own case
 * did; an own case that ran it in a text an edit wrote over may have, so the region is `unknown`, said `overwritten`.
 * An own case that stopped before it is known not to have entered: that leaves it `foreign-only`.
 */
function standingOf(record: ReachRecord, row: Row, own: (test: ExecutionTest, file: string) => boolean): { reach: Reach; kind: GrowKind } {
  const reach = reachOf(record);
  if (reach === 'entered') {
    if (row.callers!.some((test) => own(test, row.file))) return { reach, kind: 'to-read' };
    return (record.overwritten ?? []).some((test) => own(test, row.file)) ? { reach: 'overwritten', kind: 'unknown' } : { reach, kind: 'foreign-only' };
  }
  if (reach === 'loaded') return { reach, kind: 'loaded-only' };
  // A hole is a region nobody entered, where a case that could have reached it stopped: known, and unwalked.
  return { reach, kind: reach === 'unwalked' || reach === 'hole' ? 'unwalked' : 'unknown' };
}

/**
 * A region's cases with those that took a part folded into it first, a touched part's before an untouched one's,
 * each tier in the order given: a part's cases are a subset of its region's, and a limit must not cut them all.
 */
function takersFirst(cases: readonly CoveringTest[], parts: readonly Row[]): readonly CoveringTest[] {
  const keys = (rows: readonly Row[]) => new Set(rows.flatMap((part) => part.callers!.map(declaredCaseKey)));
  const touched = keys(parts.filter((part) => part.touched));
  const took = keys(parts);
  const tier = (test: CoveringTest) => (touched.has(declaredCaseKey(test)) ? 0 : took.has(declaredCaseKey(test)) ? 1 : 2);
  return [...cases].sort((left, right) => tier(left) - tier(right));
}

/**
 * A region's own cases, nearest test file first: by its nearest case's distance, then
 * the file more of whose cases entered the region, then by file. A file's cases keep
 * `covering`'s order, so a file that tests the region at length is cited before one
 * that passes through it once.
 */
function byNearestFile(cases: readonly CoveringTest[]): readonly CoveringTest[] {
  const files = new Map<string, CoveringTest[]>();
  for (const test of [...cases].sort(nearerTest)) {
    const file = files.get(test.file);
    if (file === undefined) files.set(test.file, [test]);
    else file.push(test);
  }
  return [...files.values()]
    .sort((left, right) => left[0]!.distance - right[0]!.distance || right.length - left.length || codeUnitOrder(left[0]!.file, right[0]!.file))
    .flat();
}

/** Each caller once, at the nearest distance any suite crossed into the region from. */
function nearestCallers(records: readonly ReachRecord[], callers: readonly ExecutionTest[]): readonly CoveringTest[] {
  const nearest = new Map<string, number>();
  for (const record of records) {
    for (const test of record.tests) {
      const at = nearest.get(declaredCaseKey(test));
      if (test.loaded !== true && (at === undefined || test.distance < at)) nearest.set(declaredCaseKey(test), test.distance);
    }
  }
  return callers.map((test) => ({ ...test, distance: nearest.get(declaredCaseKey(test)) ?? 0 }));
}

/**
 * The key each region of a record cut at another commit joins the first
 * reading's by: the key of the region the diff carries it to (`matchedThrough`,
 * the pairing `coverage` counts two cuts by). A region it carries to none, or
 * to one of another path no edit explains, is a region of its own text, keyed
 * by its cut so it joins only the same region of a reading cut at that commit.
 */
function framedKeys(regions: readonly CoveringRegion[], framed: readonly CoveringRegion[], hunks: readonly Hunk[], cut: string): ReadonlyMap<CoveringRegion, string> {
  const blockOf = (region: CoveringRegion): ExecutionBlock => ({
    kind: region.kind, name: region.name, path: region.address!.split('\0')[1]!, startLine: region.startLine, endLine: region.endLine, source: true, crossings: [],
  });
  const base = regions.map(blockOf);
  const now = framed.map(blockOf);
  const { pairs } = matchedThrough({ file: '', blocks: base }, { file: '', blocks: now }, hunks);
  const to = new Map(pairs);
  return new Map(regions.map((region, at) => {
    const there = to.get(base[at]!);
    const into = there === undefined ? undefined : framed[now.indexOf(there)]!;
    return [region, into === undefined ? `${regionKey(region.address!, region.kind)}\0${cut}` : regionKey(into.address!, into.kind)];
  }));
}

/**
 * Whether a changed range lands in a region: on a line of it outside every one
 * of `functions`, the functions nested in it. A region's own lines are the ones
 * none of those holds, so an edit inside a function changes that function, and
 * not the module or the function around it.
 */
function changedIn(range: LineRange, region: CoveringRegion, functions: readonly CoveringRegion[]): boolean {
  const end = Math.min(range.end, region.endLine);
  for (let line = Math.max(range.start, region.startLine); line <= end; line++) {
    if (!functions.some((inner) => inner.startLine <= line && line <= inner.endLine)) return true;
  }
  return false;
}

/**
 * Mark the rows the change is in. A scope `--function` names brings every
 * region under it (`regionsUnder`), the functions nested in it among them. A
 * function the diff touched brings its own parts, its branches, loops and the
 * like, which carry its name, and not the functions nested in it: their text
 * did not change. Without either, the whole area is. Returns the asked scopes
 * no function is under.
 */
function touch(rows: readonly Row[], bySince: boolean, functions: readonly string[] | undefined): readonly string[] {
  if (functions === undefined && !bySince) {
    for (const row of rows) row.touched = true;
    return [];
  }
  const named = rows.map((row) => ({ row, kind: row.region.kind, name: row.region.name, startLine: row.region.startLine, endLine: row.region.endLine, source: true }));
  for (const [, inFile] of groupBy(named, (one) => one.row.file)) {
    if (functions !== undefined) {
      for (const scope of functions) for (const { row } of regionsUnder(inFile, scope)) row.touched = true;
      continue;
    }
    const scopes = new Set(inFile.filter((one) => one.row.touched && one.kind === 'function').map((one) => one.name));
    for (const { row, kind, name } of inFile) if (kind !== 'module' && scopes.has(name)) row.touched = true;
  }
  return (functions ?? []).filter((scope) => functionsUnder(named, scope).length === 0);
}

/** Whether `inner` is a function written inside `region`: every function is inside its module, and a nested one carries its outer function's name. */
function nestedIn(inner: CoveringRegion, region: CoveringRegion): boolean {
  return inner !== region && inner.startLine >= region.startLine && inner.endLine <= region.endLine
    && (region.kind === 'module' || inner.name.startsWith(`${region.name}/`));
}

function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}
