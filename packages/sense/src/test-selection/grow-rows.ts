// compass: variance-authority.reach
/**
 * Every suite's reading of an area joined into one row per region: by the
 * address the case index carries it by in one cut, and through the diff
 * across two. `growArea` reads the rows; `grow --closes` finds one by its id.
 */

import { digestString } from '../digest.js';
import { regionKey } from './coverage-count.js';
import { declaredCaseKey, joinedRecord, regionRecord, type Reach, type ReachRecord } from './range-state.js';
import type { LineRange } from './diff-lines.js';
import type { CoveringRegion } from './covering-change.js';
import type { CoveringTest, ExecutionBlock, ExecutionTest } from './reverse.js';
import { matchedThrough } from './paired-regions.js';
import type { Hunk } from './placed.js';
import type { GrowKind, GrowReading } from './grow-area.js';

/** One region, every suite's reading of it joined. */
export interface Row {
  readonly file: string;
  /** The key {@link regionKey} joins it by. */
  readonly key: string;
  /** The nearest suite's reading, whose lines and name the row is said in. */
  readonly region: CoveringRegion;
  /** The diff could not place the region in the file's frame. Its lines belong to its own cut. */
  readonly unpaired?: true;
  /** It is unpaired because the edit leaves unsaid which region of the frame it is: its cases ran one that is in the frame. */
  readonly unplaced?: true;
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

/**
 * Every suite's reading of each region joined into one row in the reading {@link framesOf} gives its file: by address in
 * one cut, through the diff (`toFrame`) across two. Rows are made of `readings` alone; `framing`, read first, only frames
 * them, so another record's regions are said in its lines and named by its ids. A row's {@link Row.readings} count
 * from the first of `readings`, and `frames` from the first of `framing`. `unsaid` holds, by a frame region's
 * {@link growId}, each of `readings` with a region that may be it, by its index, and whether a case ran one of those.
 */
export function joinedRows(readings: readonly GrowReading[], framing: readonly GrowReading[] = []): { readonly all: readonly Row[]; readonly recorded: ReadonlySet<string>; readonly files: readonly string[]; readonly measured: ReadonlySet<string>; readonly frames: ReadonlyMap<string, number>; readonly unsaid: ReadonlyMap<string, ReadonlyMap<number, boolean>> } {
  const rows = new Map<string, Row>();
  const recorded = new Set<string>();
  const files = new Set<string>();
  const every = [...framing, ...readings];
  const frames = framesOf(every);
  const regionsIn = every.map((one) => new Map(one.changes.map((change) => [change.file, change.regions])));
  const measured = new Set<string>();
  const unsaid = new Map<string, Map<number, boolean>>();
  for (const [at, { changes, touched, toFrame, cut }] of readings.entries()) {
    const placed = framing.length + at;
    for (const change of changes) {
      files.add(change.file);
      if (change.recorded || change.cases.length > 0) recorded.add(change.file);
      if (change.regions.length > 0) measured.add(change.file);
      const lines = touched?.get(change.file) ?? [];
      const functions = change.regions.filter((region) => region.kind === 'function');
      const framed = frames.get(change.file);
      const frame = framed === undefined ? undefined : regionsIn[framed]!.get(change.file)!;
      const hunks = framed === undefined || framed === placed ? undefined : toFrame?.get(change.file);
      const { keys: keyOf, candidates } = hunks === undefined ? { keys: undefined, candidates: [] } : framedKeys(change.regions, frame!, hunks, cut ?? `${placed}`);
      for (const { key, ran } of candidates) {
        const of = growId(change.file, key);
        unsaid.set(of, (unsaid.get(of) ?? new Map<number, boolean>()).set(at, ran));
      }
      // A framing record's region a row is keyed to says the row: its lines and name are the ones its ids are read in.
      const said = framing.length === 0 || frame === undefined ? undefined : new Map(frame.map((one) => [regionKey(one.address!, one.kind), one]));
      for (const region of change.regions) {
        if (region.address === undefined) throw new Error(`growArea joins regions by address: read \`${change.file}\` with \`coveringChange\`'s \`addresses\``);
        const placement = keyOf?.get(region);
        const key = placement?.key ?? regionKey(region.address, region.kind);
        let row = rows.get(`${change.file}\0${key}`);
        if (row === undefined) rows.set(`${change.file}\0${key}`, (row = { file: change.file, key, region: said?.get(key) ?? region, ...(placement?.unpaired ? { unpaired: true } : {}), ...(placement?.unplaced ? { unplaced: true } : {}), records: [], readings: [], touched: false }));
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
  return { all, recorded, files: [...files], measured, frames, unsaid };
}

/** A region's id: its file and the key {@link regionKey} joins it by, hashed, so it holds between runs on unchanged code. */
export function growId(file: string, key: string): string {
  return digestString(`${file}\0${key}`).replace(/^[^:]*:/u, '').slice(0, 10);
}

interface FramedKey {
  readonly key: string;
  readonly unpaired?: true;
  readonly unplaced?: true;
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
 * `candidates` are the first reading's regions one the edit left unplaced may
 * be, each with whether a case ran one of those that may be it.
 */
function framedKeys(regions: readonly CoveringRegion[], framed: readonly CoveringRegion[], hunks: readonly Hunk[], cut: string): { readonly keys: ReadonlyMap<CoveringRegion, FramedKey>; readonly candidates: readonly { readonly key: string; readonly ran: boolean }[] } {
  const blockOf = (region: CoveringRegion): ExecutionBlock => ({
    kind: region.kind, name: region.name, path: region.address!.split('\0')[1]!, startLine: region.startLine, endLine: region.endLine, source: true, crossings: [],
  });
  const base = regions.map(blockOf);
  const now = framed.map(blockOf);
  const { pairs, unplaced } = matchedThrough({ file: '', blocks: base }, { file: '', blocks: now }, hunks);
  const to = new Map(pairs);
  const unsaid = new Set(unplaced.flatMap(({ rows }) => rows));
  const keyIn = (block: ExecutionBlock): string => {
    const into = framed[now.indexOf(block)]!;
    return regionKey(into.address!, into.kind);
  };
  const keys = new Map(regions.map((region, at): [CoveringRegion, FramedKey] => {
    const there = to.get(base[at]!);
    if (there !== undefined) return [region, { key: keyIn(there) }];
    return [region, { key: `${regionKey(region.address!, region.kind)}\0${cut}`, unpaired: true, ...(unsaid.has(base[at]!) ? { unplaced: true } : {}) }];
  }));
  const candidates = unplaced.flatMap((group) => {
    const ran = group.rows.some((row) => regions[base.indexOf(row)]!.tests.length > 0);
    return group.candidates.map((block) => ({ key: keyIn(block), ran }));
  });
  return { keys, candidates };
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

/** Whether `inner` is a function written inside `region`: every function is inside its module, and a nested one carries its outer function's name. */
function nestedIn(inner: CoveringRegion, region: CoveringRegion): boolean {
  return inner !== region && inner.startLine >= region.startLine && inner.endLine <= region.endLine
    && (region.kind === 'module' || inner.name.startsWith(`${region.name}/`));
}
