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
 * row. Nothing here reads a file: the caller names each file's package and
 * where each test is declared.
 */

import { digestString } from '../digest.js';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { caseKey, joinedRecord, outermostOf, reachOf, regionRecord, type Reach, type ReachRecord } from './range-state.js';
import { functionsUnder } from './source-target.js';
import type { LineRange } from './diff-lines.js';
import type { CoveringChange, CoveringRegion } from './covering-change.js';
import type { ExecutionTest } from './reverse.js';

/** What the record says of a region, for the reader deciding which test to write. */
export type GrowKind = 'to-read' | 'foreign-only' | 'loaded-only' | 'unknown' | 'unreached';
/** Where a region stands to the change: in it, sharing a case with it, or only in the asked files. */
export type GrowRole = 'touched' | 'neighbour' | 'area';
/** The test an unguarded region licenses: `red` fails before the change, `pin` passes now and keeps what it does. */
export type GrowMove = 'red' | 'pin' | 'none';

/** One suite's reading of the area. */
export interface GrowReading {
  /** Every region of the asked files, each with its address (`coveringChange` with `addresses`). */
  readonly changes: readonly CoveringChange[];
  /** Under a change: the lines it changed, in this record's numbers. */
  readonly touched?: ReadonlyMap<string, readonly LineRange[]>;
}

export interface GrowAsk {
  /** The package of a source file or a test file. */
  readonly ownerOf: (file: string) => string;
  /** The line a test is declared on, when its file declares a body for it. */
  readonly lineOf: (test: ExecutionTest) => number | undefined;
  /** `--function`: the scopes the change is in, each owning the functions under it. Absent: what the readings' change touched, or every region. */
  readonly functions?: readonly string[];
  /** How many own tests a region to read names. */
  readonly limit: number;
}

/** One row of the area: a region, or a region with the parts the record says the same of folded into it. */
export interface GrowRegion {
  /** For an unguarded region: its file and address, hashed, so it holds between runs on unchanged code. */
  readonly id?: string;
  readonly kind: GrowKind;
  /** For an unguarded region the record has more than one word for: `loaded`, `overwritten`, `hole`, `unknown`. */
  readonly reach?: Reach;
  readonly file: string;
  readonly name: string;
  /** `function`, `branch` or another kind of code region, as the record names it. */
  readonly region: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly package: string;
  readonly role: GrowRole;
  readonly move?: GrowMove;
  /** The cases of other packages that called into it, and their test files. */
  readonly foreign: { readonly files: number; readonly cases: number };
  /** The regions inside it the record says the same of, read as part of it. */
  readonly branches: number;
  /** For a region to read: how many of its own package's cases called into it. */
  readonly own?: number;
  /** For a region to read: the refs of the first `limit` of those cases, in {@link GrowArea.tests}. */
  readonly tests?: readonly string[];
}

/** A case a region to read cites. */
export interface GrowTest {
  /** `t1`, `t2`, ...: what a region's `tests` cite. */
  readonly ref: string;
  readonly file: string;
  readonly name: string;
  readonly line?: number;
}

/** The area as `variance grow` says it: the unguarded regions, the regions to read, and the cases they cite. */
export interface GrowArea {
  /** Ranked: a touched package first, then the most foreign traffic, then the most parts; a region whose reach is not known after every known one. */
  readonly unguarded: readonly GrowRegion[];
  readonly toRead: readonly GrowRegion[];
  /** Every case a region to read cites, once, in the order the regions first cite them, a neighbour's after every other row's. */
  readonly tests: readonly GrowTest[];
  /** Asked files no reading recorded and none declares cases in: nothing is known of them. */
  readonly unrecorded: readonly string[];
  /** Under `functions`: the scopes no region of the area is under. */
  readonly unnamed: readonly string[];
}

/** One region, every suite's reading of it joined. */
interface Row {
  readonly file: string;
  readonly address: string;
  /** The nearest suite's reading, whose lines and name the row is said in. */
  readonly region: CoveringRegion;
  readonly records: ReachRecord[];
  touched: boolean;
  reach?: Reach;
  callers?: readonly ExecutionTest[];
  kind?: GrowKind;
}

const ROLES: readonly GrowRole[] = ['touched', 'neighbour', 'area'];

/** The readings of every suite, nearest first, as the regions to read and the regions nothing in their package guards. */
export function growArea(readings: readonly GrowReading[], ask: GrowAsk): GrowArea {
  const rows = new Map<string, Row>();
  const recorded = new Set<string>();
  const files: string[] = [];
  for (const { changes, touched } of readings) {
    for (const change of changes) {
      if (!files.includes(change.file)) files.push(change.file);
      if (change.recorded || change.cases.length > 0) recorded.add(change.file);
      for (const region of change.regions) {
        const address = `${region.address ?? `${region.name}\0${region.startLine}`}\0${region.kind}`;
        const key = `${change.file}\0${address}`;
        let row = rows.get(key);
        if (row === undefined) rows.set(key, (row = { file: change.file, address, region, records: [], touched: false }));
        row.records.push(regionRecord(region));
        if (touched?.get(change.file)?.some((range) => region.startLine <= range.end && range.start <= region.endLine) === true) row.touched = true;
      }
    }
  }
  const all = [...rows.values()];
  for (const row of all) {
    const record = joinedRecord(row.records);
    row.reach = reachOf(record);
    row.callers = record.tests.filter((test) => test.loaded !== true);
    row.kind = kindOf(row, ask.ownerOf);
  }
  const unnamed = touch(all, readings.some((reading) => reading.touched !== undefined), ask.functions);

  // A part folds into the region around it in its file; a module is the file's top level, never around a function.
  const into = new Map<Row, Row[]>();
  const kept = [...groupBy(all, (row) => row.file).values()].flatMap((inFile) => [
    ...inFile.filter((row) => row.region.kind === 'module'),
    ...outermostOf(
      inFile.filter((row) => row.region.kind !== 'module').map((row) => ({ row, kind: row.region.kind, startLine: row.region.startLine, endLine: row.region.endLine, reach: row.kind! })),
      (part, scope) => into.set(scope.row, [...(into.get(scope.row) ?? []), part.row]),
    ).map(({ row }) => row),
  ]);
  const touchedRow = (row: Row) => row.touched || (into.get(row) ?? []).some((part) => part.touched);
  const cases = new Set(all.filter((row) => row.touched).flatMap((row) => row.callers!.map(caseKey)));
  const homes = new Set(kept.filter(touchedRow).map((row) => ask.ownerOf(row.file)));

  const said = kept.map((row) => {
    const owner = ask.ownerOf(row.file);
    const role: GrowRole = touchedRow(row) ? 'touched' : row.callers!.some((test) => cases.has(caseKey(test))) ? 'neighbour' : 'area';
    const foreign = row.callers!.filter((test) => ask.ownerOf(test.file) !== owner);
    const base = {
      kind: row.kind!, file: row.file, name: row.region.name, region: row.region.kind, startLine: row.region.startLine, endLine: row.region.endLine,
      package: owner, role, foreign: { files: new Set(foreign.map((test) => test.file)).size, cases: foreign.length }, branches: into.get(row)?.length ?? 0,
    };
    if (row.kind === 'to-read') {
      const own = row.callers!.filter((test) => ask.ownerOf(test.file) === owner)
        .sort((a, b) => codeUnitOrder(a.file, b.file) || codeUnitOrder(a.name, b.name));
      return { region: { ...base, own: own.length }, home: false, cited: own.slice(0, ask.limit) };
    }
    return {
      region: {
        id: digestString(`${row.file}\0${row.address}`).replace(/^[^:]*:/u, '').slice(0, 10), ...base,
        ...(row.kind === 'unknown' || row.kind === 'loaded-only' ? { reach: row.reach! } : {}),
        move: role === 'touched' ? 'red' as const : role === 'neighbour' ? 'pin' as const : 'none' as const,
      },
      home: homes.has(owner),
      cited: [],
    };
  });

  const unguarded = said.filter((one) => one.region.kind !== 'to-read').sort((a, b) =>
    Number(a.region.kind === 'unknown') - Number(b.region.kind === 'unknown') || Number(b.home) - Number(a.home)
    || b.region.foreign.files - a.region.foreign.files || b.region.foreign.cases - a.region.foreign.cases
    || b.region.branches - a.region.branches || codeUnitOrder(a.region.file, b.region.file) || a.region.startLine - b.region.startLine);
  const toRead = said.filter((one) => one.region.kind === 'to-read').sort((a, b) =>
    ROLES.indexOf(a.region.role) - ROLES.indexOf(b.region.role) || codeUnitOrder(a.region.file, b.region.file) || a.region.startLine - b.region.startLine);
  const tests = new Map<string, GrowTest>();
  const cite = (test: ExecutionTest): string => {
    const known = tests.get(caseKey(test));
    if (known !== undefined) return known.ref;
    const line = ask.lineOf(test);
    const ref = `t${tests.size + 1}`;
    tests.set(caseKey(test), { ref, file: test.file, name: test.name, ...(line === undefined ? {} : { line }) });
    return ref;
  };
  // A neighbour to read cites last: a reader that leaves it out reads t1, t2, ... with no gap.
  const refs = new Map(toRead.map((one) => [one, [] as string[]]));
  for (const one of [...toRead.filter((row) => row.region.role !== 'neighbour'), ...toRead.filter((row) => row.region.role === 'neighbour')]) {
    refs.set(one, one.cited.map(cite));
  }
  return {
    unguarded: unguarded.map((one) => one.region),
    toRead: toRead.map((one) => ({ ...one.region, tests: refs.get(one)! })),
    tests: [...tests.values()],
    unrecorded: files.filter((file) => !recorded.has(file)),
    unnamed,
  };
}

function kindOf(row: Row, ownerOf: (file: string) => string): GrowKind {
  if (row.reach === 'entered') return row.callers!.some((test) => ownerOf(test.file) === ownerOf(row.file)) ? 'to-read' : 'foreign-only';
  if (row.reach === 'loaded') return 'loaded-only';
  return row.reach === 'unwalked' ? 'unreached' : 'unknown';
}

/**
 * Mark the rows the change is in. A function the change is in brings every
 * region under it, whether `--function` named it or the diff touched a line of
 * it; without either, the whole area is. Returns the asked scopes no region is under.
 */
function touch(rows: readonly Row[], bySince: boolean, functions: readonly string[] | undefined): readonly string[] {
  if (functions === undefined && !bySince) {
    for (const row of rows) row.touched = true;
    return [];
  }
  const unnamed: string[] = [];
  for (const [, inFile] of groupBy(rows, (row) => row.file)) {
    const lines = inFile.map((row) => ({ row, kind: row.region.kind, name: row.region.name, startLine: row.region.startLine, endLine: row.region.endLine, source: true }));
    const scopes = functions ?? inFile.filter((row) => row.touched && row.region.kind === 'function').map((row) => row.region.name);
    for (const scope of scopes) for (const { row } of functionsUnder(lines, scope)) row.touched = true;
    // A function's parts carry its name: a branch of `fee` is under `fee` as `fee/inner` is.
    const named = new Set(inFile.filter((row) => row.touched && row.region.kind === 'function').map((row) => row.region.name));
    for (const row of inFile) if (row.region.kind !== 'module' && named.has(row.region.name)) row.touched = true;
  }
  if (functions !== undefined) {
    for (const scope of functions) {
      if (!rows.some((row) => row.region.kind === 'function' && (row.region.name === scope || row.region.name.startsWith(`${scope}/`)))) unnamed.push(scope);
    }
  }
  return unnamed;
}

function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return groups;
}
