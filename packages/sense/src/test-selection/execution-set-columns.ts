import { openBlob, openBytes, openWords, resident, type Bytes } from './columns.js';
import { durationWord, NO_DURATION, NO_OWNER, validSections, type Header, type Section } from './format-layout.js';
import { openCrossingSets, type CrossingSetsView } from './crossing-sets-read.js';
import type { Said } from './case-said.js';
import { saidRead } from './case-said-read.js';
import { endpointsFrom } from './case-endpoints.js';
import { checkedRows, invalid, LINES_COLUMN, LINES_OFFSETS, type RowsTable } from './case-lines.js';
import { TIMES_COLUMN, TIMES_OFFSETS, timesFrom } from './case-times.js';
import type { ExecutionTest } from './reverse.js';
import { endsAbove } from './format-validation.js';
import { LAYOUT } from './record-layout.js';

/** The version that recorded the set of cases that loaded each region, read as the flag its set implies. */
export const LOADED_SETS_FORMAT = LAYOUT.cases.loadedSets;

/**
 * A set-spelled index as the columns it is stored in, every id still an id.
 *
 * Opening it reads and checks every column — each id names a string the
 * dictionary holds, each region a set the pool holds — and decodes no string,
 * so a reader that carries most of an index across pays for integers, and
 * makes a string of only what it reasons about.
 */
/** A case index's test columns, every string an id, as either spelling stores them. */
export interface TestColumns {
  readonly testId: Uint32Array;
  readonly testFile: Uint32Array;
  readonly testName: Uint32Array;
  /**
   * How each case settled: `0` it did not say, `1` it finished, `2` it stopped.
   * Absent in an index written before cases said how they settled.
   */
  readonly testStopped: Uint8Array | undefined;
  /** Absent in an index written before cases carried a duration. */
  readonly testDuration: Uint32Array | undefined;
  readonly testLimit: Uint32Array | undefined;
  /** Each case's statement times, as `case-times.ts` lays them; absent in an index no case was timed in. */
  readonly testTimes: RowsTable | undefined;
  /** What each case said, `undefined` where none listened; absent in an index that listened to no case. */
  readonly testSaid: readonly (Said | undefined)[] | undefined;
  /** The line that reached each region a case crossed; absent in an index written without cuts. */
  readonly testLines: RowsTable | undefined;
  /** The page paths each case visited; absent in an index that kept none. */
  readonly testVisits: RowsTable | undefined;
  /** The endpoints each case asked; absent in an index that kept none. */
  readonly testEndpoints: RowsTable | undefined;
}

/** The string table: sorted by code unit, each string once. */
export interface StringTable {
  readonly blob: Uint8Array;
  readonly offsets: Uint32Array;
}

/**
 * A case index's module and region columns beside its test columns. A region's
 * `blockCalled` names the set of cases that crossed it after its module loaded,
 * and `sets.members` reads that set's case rows.
 */
export interface SetColumns extends TestColumns {
  readonly strings: StringTable;
  readonly moduleFile: Uint32Array;
  /** Where each module's regions begin, and one past the last module's. */
  readonly moduleBlocks: Uint32Array;
  readonly blockKind: Uint32Array;
  readonly blockName: Uint32Array;
  readonly blockPath: Uint32Array;
  readonly blockStart: Uint32Array;
  readonly blockEnd: Uint32Array;
  readonly blockSource: Uint8Array;
  readonly blockCalled: Uint32Array;
  /** `1` where the region ran while its module loaded, whichever version stored it. */
  readonly blockLoaded: Uint8Array;
  /**
   * Where the region around each region stands among its module's regions,
   * always before it, or {@link NO_OWNER}. Absent in an index written before
   * regions carried their owner, and in one whose producer does not write it.
   */
  readonly blockOwner: Uint32Array | undefined;
  /**
   * Each region's overwritten cases: carried onto it from a region an edit
   * reached, where they ran another text, so whether they cross it is not
   * known. A set of the pool, disjoint from `blockCalled`. Absent in an index
   * that holds none, which is the empty set at every region.
   */
  readonly blockOverwritten: Uint32Array | undefined;
  readonly sets: CrossingSetsView;
}

export function stringTable(opened: OpenedSections): StringTable {
  const offsets = columnWords(opened, 'strings.off');
  return checkedRows(columnBlob(opened, 'strings.blob', offsets), offsets);
}

/** The test columns, each id checked against a table of `strings` strings. */
export function testColumns(opened: OpenedSections, strings: number): TestColumns {
  const words = (name: string): Uint32Array => named(columnWords(opened, name), strings);
  const testId = words('tests.id');
  const testFile = words('tests.file');
  const testName = words('tests.name');
  // Written since a case carries how it settled; a file without it says nothing.
  const testStopped = opened.found.has('tests.stopped') ? columnBytes(opened, 'tests.stopped') : undefined;
  // Written since a case carries its runner's duration; a file without it timed none.
  const testDuration = opened.found.has('tests.duration') ? columnWords(opened, 'tests.duration') : undefined;
  // Written since a case carries the limit it ran under; a file without it names none.
  const testLimit = opened.found.has(LAYOUT.cases.limit) ? columnWords(opened, LAYOUT.cases.limit) : undefined;
  const testCount = testId.length;
  // Written since a case's said items are crossing sets; a file without it listened to none.
  const testSaid = Object.values(HEARD_SECTIONS).some((name) => opened.found.has(name)) ? saidOf(opened, testCount) : undefined;
  if (testFile.length !== testCount || testName.length !== testCount) throw invalid();
  if (testDuration !== undefined && testDuration.length !== testCount) throw invalid();
  if (testLimit !== undefined && testLimit.length !== testCount) throw invalid();
  for (let test = 0; test < testCount && testStopped !== undefined; test += 1) {
    if ((testStopped[test] ?? 0) > STOPPED) throw invalid();
  }
  // Written since a cut case carries the line that reached each region; a file without it cut none.
  const testLines = opened.found.has(LINES_COLUMN) ? rowsTable(opened, LINES_COLUMN, LINES_OFFSETS, testCount) : undefined;
  // Written where a cut case timed its statements; a file without it timed none.
  const testTimes = opened.found.has(TIMES_COLUMN) ? rowsTable(opened, TIMES_COLUMN, TIMES_OFFSETS, testCount) : undefined;
  // Written where a driven page said its path; a file without it kept no case's paths.
  const { visits, visitsOffsets, endpoints, endpointsOffsets } = LAYOUT.cases;
  const testVisits = opened.found.has(visits) ? rowsTable(opened, visits, visitsOffsets, testCount) : undefined;
  // Written where a driver heard what its pages asked; a file without it kept no case's endpoints.
  const testEndpoints = opened.found.has(endpoints) ? rowsTable(opened, endpoints, endpointsOffsets, testCount) : undefined;
  return { testId, testFile, testName, testStopped, testDuration, testLimit, testTimes, testSaid, testLines, testVisits, testEndpoints };
}

/** The section `case_said.rs` lays what each case said in. */
export const SAID_SECTION = 'tests.said';

/** The section `case_said.rs` lays what the code read in each case in. */
export const READ_SECTION = 'tests.read';

/** The section `case_said.rs` lays each misused `varianceBreadcrumb` call of each case in. */
export const MISUSED_SECTION = 'tests.misused';

/** The section each region's overwritten cases are named in, a set of the pool a region; written where some region holds one. */
export const OVERWRITTEN_SECTION = 'blocks.overwrittenSet';

const HEARD_SECTIONS = { said: SAID_SECTION, read: READ_SECTION, misused: MISUSED_SECTION } as const;

/** What each case heard, read off the sections and the index's crossing-set pool. */
function saidOf(opened: OpenedSections, testCount: number): readonly (Said | undefined)[] {
  const offsets = columnWords(opened, 'sets.off');
  const sections = Object.fromEntries(
    Object.entries(HEARD_SECTIONS).filter(([, name]) => opened.found.has(name)).map(([facet, name]) => [facet, columnBytes(opened, name)]),
  );
  return saidRead(
    sections,
    { bytes: columnBlob(opened, 'sets.blob', offsets), offsets },
    testCount,
  );
}

/** A column of one row of bytes a case, as the lines and the times are kept. */
function rowsTable(opened: OpenedSections, name: string, offsetsName: string, testCount: number): RowsTable {
  const offsets = columnWords(opened, offsetsName);
  if (offsets.length !== testCount + 1) throw invalid();
  return checkedRows(columnBlob(opened, name, offsets), offsets);
}

export function setColumns(opened: OpenedSections): SetColumns {
  const words = (name: string): Uint32Array => columnWords(opened, name);
  const flags = (name: string): Uint8Array => columnBytes(opened, name);
  const table = stringTable(opened);
  const strings = Math.max(table.offsets.length - 1, 0);
  const tests = testColumns(opened, strings);
  const testCount = tests.testId.length;

  const moduleFile = named(words('modules.file'), strings);
  const moduleBlocks = words('modules.blocks');
  const blockKind = named(words('blocks.kind'), strings);
  const blockName = named(words('blocks.name'), strings);
  const blockPath = named(words('blocks.path'), strings);
  const blockStart = words('blocks.start');
  const blockEnd = words('blocks.end');
  const blockSource = flags('blocks.source');
  const blockCalled = words('blocks.calledSet');
  const loadedSets = opened.header.version === LOADED_SETS_FORMAT;
  const stored = loadedSets ? words('blocks.loadedSet') : flags('blocks.loaded');
  if (moduleBlocks.length !== moduleFile.length + 1) throw invalid();
  const blockCount = blockKind.length;
  if ([blockName, blockPath, blockStart, blockEnd, blockSource, blockCalled, stored]
    .some((column) => column.length !== blockCount)) throw invalid();
  if (endsAbove(blockEnd, (block) => blockStart[block]!)) throw invalid();
  for (let module = 0; module < moduleFile.length; module += 1) {
    if (moduleBlocks[module + 1]! < moduleBlocks[module]! || moduleBlocks[module + 1]! > blockCount) throw invalid();
  }
  // Written since a region carries its owner; a file without it names no region around any.
  const blockOwner = opened.found.has('blocks.owner') ? words('blocks.owner') : undefined;
  if (blockOwner !== undefined && blockOwner.length !== blockCount) throw invalid();
  for (let module = 0; module < moduleFile.length && blockOwner !== undefined; module += 1) {
    const first = moduleBlocks[module]!;
    for (let block = first; block < moduleBlocks[module + 1]!; block += 1) {
      const owner = blockOwner[block]!;
      if (owner !== NO_OWNER && owner >= block - first) throw invalid();
    }
  }

  const blockOverwritten = opened.found.has(OVERWRITTEN_SECTION) ? words(OVERWRITTEN_SECTION) : undefined;
  if (blockOverwritten !== undefined && blockOverwritten.length !== blockCount) throw invalid();

  const setOffsets = words('sets.off');
  const sets = openCrossingSets({ bytes: columnBlob(opened, 'sets.blob', setOffsets), offsets: setOffsets, testCount });
  for (const set of blockCalled) if (set >= sets.size) throw invalid();
  for (const set of blockOverwritten ?? []) if (set >= sets.size) throw invalid();
  // A flag reads as set only where it is 1, so a byte above it is copied as the 0 it reads as.
  const blockLoaded = loadedSets
    ? Uint8Array.from(stored, (set) => (members(sets, set, testCount).length > 0 ? 1 : 0))
    : stored.some((flag) => flag > 1) ? Uint8Array.from(stored, (flag) => (flag === 1 ? 1 : 0)) : stored as Uint8Array;
  return {
    strings: table,
    ...tests,
    moduleFile, moduleBlocks,
    blockKind, blockName, blockPath, blockStart, blockEnd, blockSource, blockCalled, blockLoaded, blockOwner, blockOverwritten,
    sets,
  };
}

/** The tests in `set`, refused when the pool does not hold it or it names a test the index does not. */
export function members(sets: CrossingSetsView, set: number, testCount: number): Uint32Array {
  if (set < 0 || set >= sets.size) throw invalid();
  const found = sets.members(set);
  if (found.some((test) => test >= testCount)) throw invalid();
  return found;
}

function named(column: Uint32Array, strings: number): Uint32Array {
  for (const id of column) if (id >= strings) throw invalid();
  return column;
}

/** A record's bytes with its header read and its sections found by name, nothing yet decoded. */
export interface OpenedSections {
  readonly file: Bytes;
  readonly bytes: Uint8Array;
  readonly header: Header;
  readonly base: number;
  readonly found: ReadonlyMap<string, Section>;
}

/** Opens a record's header and finds its sections; refused when a section runs past the bytes. */
export function sectionsOf(bytes: Uint8Array): OpenedSections {
  if (bytes.length < 4) throw invalid();
  const headerLength = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).readUInt32LE(0);
  if (headerLength <= 0 || headerLength + 4 > bytes.length) throw invalid();
  const header = JSON.parse(
    Buffer.from(bytes.buffer, bytes.byteOffset + 4, headerLength).toString('utf8').replace(/\0+$/u, ''),
  ) as Header;
  const base = 4 + headerLength;
  if (!validSections(header.sections, bytes.length - base)) throw invalid();
  return {
    file: resident(bytes),
    bytes,
    header,
    base,
    found: new Map(header.sections.map((section) => [section.name, section])),
  };
}

function stored(opened: OpenedSections, name: string): Bytes {
  const section = opened.found.get(name);
  if (section === undefined) throw invalid();
  const from = opened.base + section.offset;
  return { length: section.length, read: (first, last) => opened.file.read(from + first, from + last) };
}

function whole(opened: OpenedSections, name: string): Uint8Array {
  const section = opened.found.get(name);
  if (section === undefined) throw invalid();
  return opened.file.read(opened.base + section.offset, opened.base + section.offset + section.length);
}

/** Section `name` as little-endian words, packed or not; refused when the record lacks it. */
export function columnWords(opened: OpenedSections, name: string): Uint32Array {
  const section = opened.found.get(name);
  if (section === undefined) throw invalid();
  if (section.rows !== undefined) return openWords(stored(opened, name), section.rows).all();
  if (section.length % 4 !== 0) throw invalid();
  const bytes = whole(opened, name);
  return new Uint32Array(bytes.buffer, bytes.byteOffset, section.length / 4);
}

/** Section `name` as bytes, packed or not; refused when the record lacks it. */
export function columnBytes(opened: OpenedSections, name: string): Uint8Array {
  const section = opened.found.get(name);
  if (section === undefined) throw invalid();
  return section.rows === undefined ? whole(opened, name) : openBytes(stored(opened, name), section.rows).all();
}

/** Section `name` as one blob that `offsets` cuts, packed or not; refused when the record lacks it. */
export function columnBlob(opened: OpenedSections, name: string, offsets: Uint32Array): Uint8Array {
  const section = opened.found.get(name);
  if (section === undefined) throw invalid();
  return section.rows === undefined
    ? whole(opened, name)
    : openBlob(stored(opened, name), () => offsets).all();
}

/**
 * How each case settled, one byte per test: nothing said, finished, stopped.
 *
 * Three states, as `crossings.loaded` has, because a producer that cannot see
 * a case settle must not be read as one that saw it finish.
 */
const UNSETTLED = 0;
const FINISHED = 1;
const STOPPED = 2;

export function stoppedColumn(tests: readonly ExecutionTest[]): Uint8Array {
  return Uint8Array.from(tests, (test) =>
    test.stopped === undefined ? UNSETTLED : test.stopped ? STOPPED : FINISHED);
}

export function stoppedFrom(column: Uint8Array | undefined, at: number): { readonly stopped?: boolean } {
  const held = column?.[at];
  if (held === undefined || held === UNSETTLED) return {};
  if (held === FINISHED) return { stopped: false };
  if (held === STOPPED) return { stopped: true };
  throw invalid();
}

/**
 * Each case's duration as its runner reported it, one word per test in whole
 * milliseconds, {@link NO_DURATION} for a case no runner timed.
 */
export function durationColumn(tests: readonly ExecutionTest[]): Uint32Array {
  return Uint32Array.from(tests, (test) => durationWord(test.duration));
}

/**
 * `tests.limit` for these cases. Zero is a runner's word for no limit, so it is
 * written as none, and an endless one has no word to be written as.
 */
export function limitColumn(tests: readonly ExecutionTest[]): Uint32Array {
  return Uint32Array.from(tests, (test) => durationWord(test.limit === 0 ? undefined : test.limit));
}

export function limitFrom(column: Uint32Array | undefined, at: number): { readonly limit?: number } {
  const held = column?.[at];
  return held === undefined || held === NO_DURATION ? {} : { limit: held };
}

/**
 * The limit of one case across its frames: the longest, the one a slow frame
 * could still pass under. Zero is a runner's word for no limit, so it is the longest.
 */
export function limitAcross(first: number | undefined, second: number | undefined): { readonly limit?: number } {
  if (first === undefined && second === undefined) return {};
  if (first === 0 || second === 0) return { limit: 0 };
  return { limit: Math.max(first ?? 0, second ?? 0) };
}

export function durationFrom(column: Uint32Array | undefined, at: number): { readonly duration?: number } {
  const held = column?.[at];
  return held === undefined || held === NO_DURATION ? {} : { duration: held };
}

/** One case off the test columns. */
export function testAt(columns: TestColumns, at: number, string: (id: number) => string): ExecutionTest {
  return {
    id: string(columns.testId[at]!),
    file: string(columns.testFile[at]!),
    name: string(columns.testName[at]!),
    ...stoppedFrom(columns.testStopped, at),
    ...durationFrom(columns.testDuration, at),
    ...limitFrom(columns.testLimit, at),
    ...timesFrom(columns.testTimes, at),
    ...endpointsFrom(columns.testEndpoints, at),
    ...(columns.testSaid?.[at] === undefined ? {} : { said: columns.testSaid[at] }),
  };
}

export function fail(): never {
  throw invalid();
}
