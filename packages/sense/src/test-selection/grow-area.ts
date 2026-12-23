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

import { codeUnitOrder } from '@variance-authority/core/segment';
import { declaredCaseKey, outermostOf, reachOf, type Reach, type ReachRecord } from './range-state.js';
import { functionsUnder, regionsUnder } from './source-target.js';
import type { LineRange } from './diff-lines.js';
import { unheldLines, type CoveringChange, type CoveringRegion } from './covering-change.js';
import { nearerTest, type CoveringTest, type ExecutionTest } from './reverse.js';
import type { Hunk } from './placed.js';
import { growId, joinedRows, type Row } from './grow-rows.js';

/** What the record says of a region, for the reader deciding which test to write; the unguarded kinds keep the word {@link Reach} has. */
export type GrowKind = 'to-read' | 'foreign-only' | 'loaded-only' | 'unknown' | 'unwalked';
/** Where a region stands to the change: in it, sharing a case with it, or only in the asked files. */
export type GrowRole = 'touched' | 'neighbour' | 'area';
/**
 * The test an unguarded region licenses: `red` fails before the change, `pin` passes now and keeps what it does.
 * `expose` licenses none: no test can see what the region does until the region returns it or takes it as an argument.
 */
export type GrowMove = 'red' | 'pin' | 'expose' | 'none';

/** One suite's reading of the area. */
export interface GrowReading {
  /** Every region of the asked files, each with its address, as `coveringChange` reads it. */
  readonly changes: readonly CoveringChange[];
  /** The cases that reading declares, including those outside the asked files' reach. */
  readonly tests?: readonly Pick<ExecutionTest, 'file' | 'name'>[];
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
  /** The kind its suite declares, when this reading is of a declared suite. */
  readonly suiteKind?: import('./suites.js').SuiteKind;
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
  /** `--function`: the scopes the change is in, each owning the regions under it. Absent or empty: what the readings' change touched, or, with no change named, no region. */
  readonly functions?: readonly string[];
  /** How many own tests a region to read names. */
  readonly limit: number;
  /**
   * The suites asked about whose records were not read: their cases may run any region the records read leave
   * without an own test. A suite that loaded a file without instrumenting it is unread for that file too.
   */
  readonly unread?: readonly string[];
  /**
   * Per asked module, what each of its functions does that no test sees (`regionEffects`), read in the text the record
   * of its rows was cut from, or why that was not read. A file absent here is not a module, or that text does not hold
   * it. A function row whose address the text read holds no entry for was not read either, and is named so.
   */
  readonly effects?: ReadonlyMap<string, readonly RegionEffects[] | { readonly unread: string }>;
}

/** What one function does that no test sees from outside it, by the address the case index carries it by. */
export interface RegionEffects {
  readonly address: string;
  /** It returns a value. */
  readonly returns: boolean;
  /** It assigns, updates or deletes a module-level binding, or a member of one, that no export, call it is handed to, or returning or exported function shows. */
  readonly writes: boolean;
  /** It reads the global clock, random source or `fetch`, and hands what it read to no call. */
  readonly clock: boolean;
  readonly random: boolean;
  readonly fetch: boolean;
}

/** What a region does that no test can see, and the move that would let one: a returned value, or a function argument. */
export interface Unobserved {
  readonly effect: 'module-state' | 'clock' | 'random' | 'fetch';
  readonly expose: 'return' | 'argument';
}

/** One row of the area: a region, or a region with the parts the record says the same of folded into it. */
export interface GrowRegion {
  /** For an unguarded region: its file and address, hashed, so it holds between runs on unchanged code. */
  readonly id?: string;
  readonly kind: GrowKind;
  /** For an unguarded region the record says more of than its kind: `loaded`, `hole` (a case stopped before it), `overwritten`, `left-out` (a comment keeps its code out of the recording), `unknown`. */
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
   * its file, not read or loading it uninstrumented: those suites, and what the records read say of it. Its kind is
   * then `unknown`.
   */
  readonly unread?: { readonly suites: readonly string[]; readonly kind: Exclude<GrowKind, 'to-read'> };
  /**
   * The same for a suite that read the file: a case of it ran a region that may be this one, and the edit since leaves
   * unsaid whether it is ({@link GrowArea.unsettled}).
   */
  readonly unsettled?: { readonly suites: readonly string[]; readonly kind: Exclude<GrowKind, 'to-read'> };
  /** For a region to read: how many of its own package's cases called into it. */
  readonly own?: number;
  /** For an observability hole, whose move is `expose`: what it does that neither a return nor a call it makes shows, and what would expose each. */
  readonly unobserved?: readonly Unobserved[];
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
  /** Ranked: a touched package first, then touched before neighbour before the rest, then a touched region's module (its file) before another module, then the most foreign traffic, then the most parts; a region whose reach is not known after every known one. A hole is unwalked, its reach kept. */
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
  /**
   * The regions a case ran in a suite's record of an older text that the edit since left beside others of their name,
   * in that record's lines: nothing says which region they are now, so their cases are credited to none.
   */
  readonly unsettled: readonly GrowUnsettled[];
  /** Under `functions`: the scopes no function of the area is under. */
  readonly unnamed: readonly string[];
  /** Asked files whose functions' effects were not read, and why: an observability hole among their rows is offered as a test. */
  readonly effectsUnread: readonly { readonly file: string; readonly reason: string }[];
}

/** A region of a suite's older record that no region now is certain to be, as that record places it. */
export interface GrowUnsettled {
  readonly suite: string;
  readonly file: string;
  /** `function`, `branch` or another kind of code region, as the record names it. */
  readonly region: string;
  readonly name: string;
  readonly startLine: number;
  readonly endLine: number;
}

/** How many rows of each kind an area holds, and how many in all: the line `grow` ends on. */
export type GrowCounts = { readonly regions: number; readonly holes: number } & Readonly<Record<GrowKind, number>>;

/** Every kind, in the order `grow` counts them. */
export const GROW_KINDS: readonly GrowKind[] = ['to-read', 'foreign-only', 'loaded-only', 'unknown', 'unwalked'];

const ROLES: readonly GrowRole[] = ['touched', 'neighbour', 'area'];
const NO_PACKAGE: GrowPackage = { home: '', name: '.' };

/** The readings of every suite, nearest first, as the regions to read and the regions nothing in their package guards. */
export function growArea(readings: readonly GrowReading[], ask: GrowAsk): GrowArea {
  return areaOf(readings, ask).area;
}

/** One region as {@link areaOf} joined it from every suite's reading: the nearest suite's region, each suite's record of it with the index of the reading it came from, and the cases that called in. */
export type GrowJoined = Readonly<Required<Pick<Row, 'file' | 'region' | 'callers'>>> & {
  readonly unpaired?: true;
  readonly records: readonly Row['records'][number][];
  readonly readings: readonly number[];
};

/** {@link areaOf}'s answer: the area, every region it says by id, folded parts apart, and every row it was joined from by the same id. */
export interface GrowAreaOf {
  readonly area: GrowArea;
  readonly regions: ReadonlyMap<string, GrowRegion>;
  readonly parts: ReadonlyMap<string, GrowRegion>;
  readonly rows: ReadonlyMap<string, GrowJoined>;
  /** By the id of a region a reading holds one or more that may be it, but are not known to be: those readings, by index, and whether a case ran one there. */
  readonly unsaid: ReadonlyMap<string, ReadonlyMap<number, boolean>>;
  /** Whether a change or a function was named: with neither, nothing is touched, and every region is the area's. */
  readonly changed: boolean;
}

/**
 * {@link growArea}, and every region it says, guarded or not, by the id
 * {@link growId} gives its row: the role a region to read has is not output,
 * and `grow --closes` reads it here. `parts` says each region folded into
 * another as it would stand as a row of its own, by its id. `framing` frames
 * the rows as `joinedRows` does: another record's ids name them, in its lines.
 */
export function areaOf(readings: readonly GrowReading[], ask: GrowAsk, framing: readonly GrowReading[] = []): GrowAreaOf {
  const packageOf = (file: string): GrowPackage => ask.packages.get(file) ?? NO_PACKAGE;
  const own = (test: ExecutionTest, file: string): boolean => packageOf(test.file).home === packageOf(file).home;
  // No scope named is no narrowing: the change touched what the readings say, and with no change named, nothing.
  const scopes = ask.functions === undefined || ask.functions.length === 0 ? undefined : ask.functions;
  const changed = scopes !== undefined || readings.some((reading) => reading.touched !== undefined);
  const { all, recorded, files, measured, frames, unsaid } = joinedRows(readings, framing);
  for (const row of all) Object.assign(row, standingOf(row.record!, row, own));
  const unnamed = touch(all, scopes);

  const suiteAt = (at: number): string => readings[at]!.suite ?? `reading ${at + 1}`;
  const unsettledOf = ({ file, key }: Row): readonly string[] =>
    [...new Set([...unsaid.get(growId(file, key)) ?? []].flatMap(([at, ran]) => (ran ? [suiteAt(at)] : [])))];
  // A part folds into the region around it in its file when the records say the same of both: the same kind, the
  // same reach word and the same suites that cannot place it, so a hole never folds into a region nobody could have
  // reached, nor the reverse, nor one a case may run into one no case does. A function is always a row: its reach is
  // read with its own name, which its branches and loops carry and a nested function does not, so nothing folds
  // across a function. A module is the file's top level, never around a function.
  const into = new Map<Row, Row[]>();
  const kept = [...groupBy(all.filter((row) => row.unplaced !== true), (row) => row.file).values()].flatMap((inFile) => [
    ...inFile.filter((row) => row.region.kind === 'module'),
    ...outermostOf(
      inFile.filter((row) => row.region.kind !== 'module').map((row) => ({ row, kind: row.region.kind, startLine: row.region.startLine, endLine: row.region.endLine, reach: [row.kind!, row.reach!, row.region.name, ...(row.kind === 'to-read' ? [] : unsettledOf(row))].join('\0') })),
      (part, scope) => {
        const parts = into.get(scope.row);
        if (parts === undefined) into.set(scope.row, [part.row]);
        else parts.push(part.row);
      },
    ).map(({ row }) => row),
  ]);
  const touchedRow = (row: Row) => row.touched || (into.get(row) ?? []).some((part) => part.touched);
  const cases = new Set(all.filter((row) => row.touched).flatMap((row) => row.callers!.map(declaredCaseKey)));
  // The boundaries a hole sits inside: a touched region's package, and its module, the file. Role ranks between the
  // two, so a hole that licenses no test under a change never outranks a neighbour of the package that licenses a pin.
  const homes = new Set(kept.filter(touchedRow).map((row) => packageOf(row.file).home));
  const modules = new Set(kept.filter(touchedRow).map((row) => row.file));

  const unreadOf = ({ file }: Row): readonly string[] => [...new Set([
    ...ask.unread ?? [],
    // A record that measured no line of the file, or was made before the file existed, read none of it.
    ...readings.flatMap((reading, at) => reading.changes.some((change) => change.file === file && ((change.recorded && change.regions.length === 0) || change.absentAt !== undefined))
      ? [suiteAt(at)] : []),
  ])];
  const regions = new Map<string, GrowRegion>();
  const unaddressed: { file: string; reason: string }[] = [];
  const sayRow = (row: Row) => {
    const role: GrowRole = touchedRow(row) ? 'touched' : row.callers!.some((test) => cases.has(declaredCaseKey(test))) ? 'neighbour' : 'area';
    const foreign = row.callers!.filter((test) => !own(test, row.file));
    const base = {
      kind: row.kind!, file: row.file, name: row.region.name, region: row.region.kind, startLine: row.region.startLine, endLine: row.region.endLine,
      package: packageOf(row.file).name, role, foreign: { files: new Set(foreign.map((test) => test.file)).size, cases: foreign.length }, branches: into.get(row)?.length ?? 0,
    };
    if (row.kind === 'to-read') {
      const mine = row.callers!.filter((test) => own(test, row.file));
      return { region: { ...base, own: mine.length }, home: false, module: false, cited: takersFirst(byNearestFile(mine), into.get(row) ?? []).slice(0, ask.limit) };
    }
    // A suite that measured no line of the file may run what the records read do not: absent is not empty.
    const kind = row.kind as Exclude<GrowKind, 'to-read'>;
    const [unread, unsettled] = [unreadOf(row), unsettledOf(row)];
    const doubted = {
      ...(unread.length + unsettled.length === 0 ? {} : { kind: 'unknown' as const }),
      ...(unread.length === 0 ? {} : { unread: { suites: unread, kind } }),
      ...(unsettled.length === 0 ? {} : { unsettled: { suites: unsettled, kind } }),
    };
    const effects = ask.effects?.get(row.file);
    const read = effects === undefined || 'unread' in effects ? undefined : effects.find((one) => one.address === row.region.address);
    // A function the record holds and the text read does not was not read: absent is not empty.
    if (effects !== undefined && !('unread' in effects) && read === undefined && row.region.kind === 'function') {
      unaddressed.push({ file: row.file, reason: `the text read holds no function \`${row.region.name}\` where the record does` });
    }
    const unobserved = unobservedOf(read);
    const region: GrowRegion = {
      id: growId(row.file, row.key), ...base, ...doubted,
      ...(row.reach === 'entered' || row.reach === 'unwalked' ? {} : { reach: row.reach! }),
      // A test cannot see what an observability hole does, so it licenses none until the region exposes it.
      // Nor does code a comment leaves out of the recording: no run would show the test reached it.
      // With no change named nothing is about to change, so a test written for the region passes now: a pin.
      ...(unobserved === undefined ? { move: row.reach === 'left-out' ? 'none' : role === 'touched' ? 'red' : role === 'neighbour' || !changed ? 'pin' : 'none' } : { move: 'expose', unobserved }),
    };
    return { region, home: homes.has(packageOf(row.file).home), module: modules.has(row.file), cited: [] };
  };
  const said = kept.map(sayRow);
  for (const [at, one] of said.entries()) regions.set(growId(kept[at]!.file, kept[at]!.key), one.region);
  const parts = new Map([...into.values()].flat().map((part) => [growId(part.file, part.key), sayRow(part).region]));

  const unguarded = said.filter((one) => one.region.kind !== 'to-read').sort((a, b) =>
    Number(a.region.kind === 'unknown') - Number(b.region.kind === 'unknown') || Number(b.home) - Number(a.home)
    || ROLES.indexOf(a.region.role) - ROLES.indexOf(b.region.role) || Number(b.module) - Number(a.module)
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
    unplaced: scopes === undefined ? unplacedOf([...framing, ...readings], frames) : [],
    unsettled: all.filter((row) => row.unplaced === true).flatMap((row) => row.readings.flatMap((at, one) => (row.records[one]!.tests.length === 0 ? [] : [{
      suite: suiteAt(at), file: row.file, region: row.region.kind, name: row.region.name, startLine: row.region.startLine, endLine: row.region.endLine,
    }]))).sort((a, b) => codeUnitOrder(a.file, b.file) || a.startLine - b.startLine || codeUnitOrder(a.suite, b.suite)),
    testFiles: [...cased.keys()].filter((file) => !measured.has(file)).sort(codeUnitOrder).map((file) => ({ file, cases: cased.get(file)!.size })),
    unnamed,
    effectsUnread: [...[...(ask.effects ?? [])].flatMap(([file, effects]) => ('unread' in effects ? [{ file, reason: effects.unread }] : [])), ...unaddressed]
      .sort((one, other) => codeUnitOrder(one.file, other.file) || codeUnitOrder(one.reason, other.reason)),
  };
  return { area, regions, parts, changed, unsaid, rows: new Map(all.map((row) => [growId(row.file, row.key), { file: row.file, region: row.region, callers: row.callers!, ...(row.unpaired ? { unpaired: true as const } : {}), records: row.records, readings: row.readings }])) };
}

/** The rows of `area` counted by kind, and how many of them are observability holes. */
export function growCounts(area: Pick<GrowArea, 'unguarded' | 'toRead'>): GrowCounts {
  const all = [...area.unguarded, ...area.toRead];
  return { regions: all.length, holes: area.unguarded.filter((region) => region.move === 'expose').length, ...Object.fromEntries(GROW_KINDS.map((kind) => [kind, all.filter((region) => region.kind === kind).length])) } as GrowCounts;
}

/**
 * What a function does that no test can see: a write to module state, or a direct read of the clock, a random
 * source or `fetch`, when it returns no value. A returned value would show the write; a function argument
 * would let a test hand in the clock, the random source or the fetch. Nothing when its effect shows.
 */
function unobservedOf(effects: RegionEffects | undefined): readonly Unobserved[] | undefined {
  if (effects === undefined || effects.returns) return undefined;
  const found: Unobserved[] = [
    ...(effects.writes ? [{ effect: 'module-state', expose: 'return' } as const] : []),
    ...(['clock', 'random', 'fetch'] as const).filter((read) => effects[read]).map((effect) => ({ effect, expose: 'argument' }) as const),
  ];
  return found.length === 0 ? undefined : found;
}

/**
 * The test file of every case a region's record names (callers, passengers, cases that stopped before it and
 * cases that ran it overwritten): each one `growArea` may ask the package of, so a caller hands it them all.
 */
export function regionCaseFiles(region: CoveringRegion): readonly string[] {
  return [...region.tests, ...region.passengers ?? [], ...region.stopped ?? [], ...region.overwritten ?? []].map((test) => test.file);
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
 * did; an own case that ran it in a text an edit wrote over may have, so the region is `unknown`, said `overwritten`,
 * and so may any case where a comment leaves its code out of the recording, said `left-out`.
 * An own case that stopped before it is known not to have entered: that leaves it `foreign-only`.
 */
function standingOf(record: ReachRecord, row: Row, own: (test: ExecutionTest, file: string) => boolean): { reach: Reach; kind: GrowKind } {
  const reach = reachOf(record);
  if (reach === 'entered') {
    if (row.callers!.some((test) => own(test, row.file))) return { reach, kind: 'to-read' };
    if ((record.overwritten ?? []).some((test) => own(test, row.file))) return { reach: 'overwritten', kind: 'unknown' };
    return record.leftOut === true ? { reach: 'left-out', kind: 'unknown' } : { reach, kind: 'foreign-only' };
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

/**
 * Mark the rows the change is in. A scope `--function` names brings every
 * region under it (`regionsUnder`), the functions nested in it among them. A
 * function the diff touched brings its own parts, its branches, loops and the
 * like, which carry its name, and not the functions nested in it: their text
 * did not change. Without either, no row is. Returns the asked scopes no
 * function is under.
 */
function touch(rows: readonly Row[], functions: readonly string[] | undefined): readonly string[] {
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

function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [item]);
    else group.push(item);
  }
  return groups;
}
