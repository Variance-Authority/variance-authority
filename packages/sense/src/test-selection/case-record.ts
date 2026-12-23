import { closeSync, openSync } from 'node:fs';
import { attemptsKept, keptAttemptsOf } from './attempts-kept.js';
import type { RecordedAttempt } from './attempts-record.js';
import { decodeChecks, type ChecksSection } from './checks-record.js';
import { isMissing } from './instrumented-modules.js';
import { descriptor } from './coverage-file.js';
import { decodeRecordedEyes, readableEyes, type EyesSection } from './eyes-record.js';
import { invalid } from './format-validation.js';
import { BLOB, DURATION, FORMAT, framedHeader, NAMES, LANE, PHASES, START, sections, UNCASED_FORMAT, validSections, type Header, type Section, type Stored } from './format-layout.js';
import type { Bytes } from './columns.js';
import { LAYOUT } from './record-layout.js';
import { STARTED_SECTIONS } from './started-programs.js';

/**
 * What a run recorded about its cases, one section a part inside the record its
 * coverage is, so every rule that moves a record — landing, layering, seeding, a
 * share — moves the cases with it (spec 0094). An absent part was not
 * collected, and a reader answers *unmeasured* for it, never *none*.
 *
 * FIXME: `cases` and `cases.before` each re-encode the module and block table
 * the coverage sections hold; spec 0094 lays the crossings onto those blocks.
 */
export interface CaseSections {
  /** `cases`: the case index, in the set spelling `execution-set-format.ts` writes. */
  readonly index?: Uint8Array;
  /** `cases.before`: what the index held for the last run's files before it landed, the base an edit to a test is compared against. */
  readonly before?: Uint8Array;
  /** `cases.last`: that run, named as JSON. */
  readonly last?: Uint8Array;
  /** `eyes`: the Eyes journals of the cases that kept one, by case and attempt (`eyes-record.ts`). */
  readonly eyes?: Uint8Array;
  /** `cases.attempts`: how each attempt of each case ended (`attempts-record.ts`); absent, attempts were not kept. */
  readonly attempts?: Uint8Array;
  /** `run.base`: the record the run started from (`record-base.ts`), so shards of one build that restored two records refuse to combine. */
  readonly base?: Uint8Array;
  /** `cases.readings`: the earlier readings of cases run again over the code they read before, as bytes (`readings-bytes.ts`). */
  readonly readings?: Uint8Array;
  /** `run.checks`: which declared checks the last run entered, and its scope (`checks-record.ts`); absent, it kept none. */
  readonly checks?: Uint8Array;
}

/** The bytes each section occupies, read from its directory without decoding its contents. */
export interface RecordStorage {
  readonly format: number;
  readonly bytes: number;
  /** The header and all bytes outside the named sections. */
  readonly overheadBytes: number;
  readonly sections: readonly {
    readonly name: string;
    readonly bytes: number;
    /** Physical storage elements, not a count of tests or cases. */
    readonly rows: number;
    readonly width: number;
    readonly packed: boolean;
  }[];
}

/**
 * A record's storage directory, without reading its columns or case payloads.
 * Section sizes include any nested record: add only these top-level sizes.
 */
export function recordStorageAt(file: string): RecordStorage {
  const fd = openSync(file, 'r');
  try {
    const bytes = descriptor(fd);
    const { header } = directoryOf(bytes);
    const sections = header.sections.map((section) => ({
      name: section.name, bytes: section.length,
      rows: section.rows ?? section.length / section.width,
      width: section.width, packed: section.rows !== undefined,
    }));
    return {
      format: header.version, bytes: bytes.length,
      overheadBytes: bytes.length - sections.reduce((sum, section) => sum + section.bytes, 0),
      sections,
    };
  } finally {
    closeSync(fd);
  }
}

const PARTS = Object.fromEntries(LAYOUT.coverage.parts) as Readonly<Record<keyof CaseSections, string>>;
const ALL = Object.keys(PARTS) as readonly (keyof CaseSections)[];
const KNOWN: ReadonlySet<string> = new Set<string>([...NAMES, DURATION, PHASES, START, LANE, ...STARTED_SECTIONS, BLOB, ...Object.values(PARTS)]);

/**
 * The case sections of a record held in memory.
 *
 * Refuses a record holding a section this build does not know: every fold
 * reads the record it lays over through here, and a section it cannot name is
 * one it would drop.
 */
export function caseSectionsOf(record: Uint8Array): CaseSections {
  return caseSectionsIn({ length: record.length, read: (from, to) => record.subarray(from, to) });
}

/** The case sections of a record read through `file`, and of them only `parts`. */
function caseSectionsIn(file: Bytes, parts: readonly (keyof CaseSections)[] = ALL): CaseSections {
  return partsOf(opened(file), parts);
}

/**
 * A record holding a section this build cannot name: a fold over it would drop
 * that section, so it refuses instead. Distinct from a record that does not
 * read at all, which the lay of its coverage refuses.
 */
export class UnknownSection extends Error {
  constructor(readonly section: string) {
    super(`the record holds a section this build does not know, and would drop it: ${section}`);
  }
}

/**
 * The case sections a run lays its own over: none when the record at
 * `coverageFile` is missing or its cases do not read, and a refusal when it
 * holds a section this build would drop. A record that does not read at all
 * is refused by the lay of its coverage (`anotherBuilds`), not here. Reads
 * only `parts` when given.
 */
export function casesRecordedOver(coverageFile: string, parts?: readonly (keyof CaseSections)[]): CaseSections {
  try {
    return caseSectionsAt(coverageFile, parts);
  } catch (error) {
    if (error instanceof UnknownSection) throw error;
    return {};
  }
}

/**
 * The case sections of the record at `coverageFile`, reading only them, and of
 * them only `parts`; none when there is no record.
 */
export function caseSectionsAt(coverageFile: string, parts: readonly (keyof CaseSections)[] = ALL): CaseSections {
  let fd: number;
  try {
    fd = openSync(coverageFile, 'r');
  } catch (error) {
    if (isMissing(error)) return {};
    throw error;
  }
  try {
    return caseSectionsIn(descriptor(fd), parts);
  } finally {
    closeSync(fd);
  }
}

/** The case index the record at `coverageFile` carries, or `undefined` when it kept none. */
export async function caseIndexOf(coverageFile: string): Promise<Buffer | undefined> {
  const index = caseSectionsAt(coverageFile, ['index']).index;
  return index === undefined ? undefined : Buffer.from(index);
}

/** What the record at `coverageFile` holds of Eyes (`eyes-record.ts`); `undefined` when it kept none. */
export function recordedEyesAt(coverageFile: string): EyesSection | undefined {
  const { eyes } = caseSectionsAt(coverageFile, ['eyes']);
  return eyes === undefined ? undefined : decodeRecordedEyes(eyes);
}

/**
 * How each attempt of each of `cases` ended in the record at `coverageFile`
 * (`attempts-record.ts`), in the order asked: no row when the runner reported
 * none, and `undefined` when the record kept no attempts — a record written
 * before attempts were kept, or by a layout this build does not read, one with
 * no case index to name its rows, or no record at all.
 */
export function recordedAttemptsAt(coverageFile: string, cases: readonly string[]): readonly RecordedAttempt[] | undefined {
  const { attempts, index } = caseSectionsAt(coverageFile, ['attempts', 'index']);
  return keptAttemptsOf(attempts, index, cases);
}

/**
 * Which declared checks the last run entered in the record at `coverageFile`
 * (`checks-record.ts`); `undefined` when the record kept none — its run declared
 * no check, it was written before checks were kept, or there is no record.
 */
export function recordedChecksAt(coverageFile: string): ChecksSection | undefined {
  const { checks } = caseSectionsAt(coverageFile, ['checks']);
  return checks === undefined ? undefined : decodeChecks(checks);
}

/**
 * `sections` without the last run's checks: a run lays its own over the
 * record's whole, so a record's are never carried into the next.
 */
export function withoutChecks(sections: CaseSections): CaseSections {
  const { checks: _, ...rest } = sections;
  return rest;
}

/**
 * What the record held in `bytes` keeps of Eyes; `undefined` when it kept none,
 * as a case index on its own keeps none. A reader that also takes the index
 * reads both off the same bytes, so they are one run's even when a landing
 * replaces the file between two reads of it.
 */
export function recordedEyesOf(bytes: Uint8Array): EyesSection | undefined {
  if (framedHeader(bytes)?.sections.some((section) => section.name === PARTS.eyes) !== true) return undefined;
  const { eyes } = partsOf(opened({ length: bytes.length, read: (from, to) => bytes.subarray(from, to) }), ['eyes']);
  return decodeRecordedEyes(eyes!);
}

/**
 * The case index `bytes` hold: the `cases` section when they are a record that
 * carries one, and `bytes` themselves otherwise, which the index reader then
 * reads or refuses on its own terms. `native/src/journey_columns.rs` answers
 * the same question for the addon.
 */
export function recordedCases(bytes: Uint8Array): Uint8Array {
  const cases = framedHeader(bytes)?.sections.find((section) => section.name === PARTS.index && section.rows === undefined);
  if (cases === undefined) return bytes;
  const base = 4 + Buffer.from(bytes.buffer, bytes.byteOffset, 4).readUInt32LE(0);
  return bytes.subarray(base + cases.offset, base + cases.offset + cases.length);
}

/**
 * Whether the record at `coverageFile` carries a case index, read off its
 * header alone: false where no record is there or its header lists no case
 * index, and `undefined` where a file is there whose header does not read, as
 * what it keeps is unknown rather than none. A reader refuses that file on its
 * own terms.
 */
export function keepsCases(coverageFile: string): boolean | undefined {
  return sectionsAt(coverageFile)?.some((section) => section.name === PARTS.index);
}

/**
 * Whether the record at `coverageFile` holds cases and no coverage, read off
 * its header alone: a record its run wrote having instrumented no module. False
 * for a record that is missing or does not read, which a reader refuses on its
 * own terms.
 */
export function withoutCoverage(coverageFile: string): boolean {
  const sections = sectionsAt(coverageFile);
  return sections !== undefined && sections.length > 0 && sections.every((section) => isCasePart(section.name));
}

/**
 * The record a run that instrumented no module writes: its case sections, and
 * none of the coverage sections, because that coverage is absent rather than
 * empty. `openTestCoverage` refuses it as `RecordWithoutCoverage`.
 */
export function recordOfCases(cases: CaseSections): Buffer {
  const parts: Record<string, Stored> = {};
  for (const [part, name] of Object.entries(PARTS) as [keyof CaseSections, string][]) {
    const bytes = cases[part];
    if (bytes !== undefined) parts[name] = { plain: Buffer.from(bytes), rows: bytes.length, width: 1 };
  }
  return sections(parts, FORMAT);
}

/**
 * The sections the header of the record at `coverageFile` lists: none where no
 * record is there, and `undefined` where its header does not read, by the test
 * a record reader applies to it.
 */
function sectionsAt(coverageFile: string): readonly Section[] | undefined {
  let fd: number;
  try {
    fd = openSync(coverageFile, 'r');
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
  try {
    return directoryIn(descriptor(fd))?.header.sections;
  } finally {
    closeSync(fd);
  }
}

/**
 * `record` with its case sections replaced by `cases`.
 *
 * Every other section is carried as stored, packed or not, so a reader of the
 * coverage reads the same columns it did. A part `cases` leaves out is absent
 * from the result. A record of the layout before the case sections that is
 * given some is written as the current layout, which is the one that has them.
 */
export function withCaseSections(record: Uint8Array, cases: CaseSections): Buffer {
  const file = opened({ length: record.length, read: (from, to) => record.subarray(from, to) });
  const carried: Record<string, Stored> = {};
  for (const section of [...file.header.sections].sort((left, right) => left.offset - right.offset)) {
    if (isCasePart(section.name)) continue;
    const raw = Buffer.from(file.read(section));
    carried[section.name] =
      section.rows === undefined
        ? { plain: raw, rows: raw.length / section.width, width: section.width }
        : { plain: raw, rows: section.rows, packed: raw, width: section.width };
  }
  let cased = false;
  for (const [part, name] of Object.entries(PARTS) as [keyof CaseSections, string][]) {
    const bytes = cases[part];
    if (bytes === undefined) continue;
    carried[name] = { plain: Buffer.from(bytes), rows: bytes.length, width: 1 };
    cased = true;
  }
  const version = file.header.version as number;
  return sections(carried, cased && version === UNCASED_FORMAT ? FORMAT : version);
}

/**
 * `record` as another checkout takes it: the case index, its earlier readings,
 * its Eyes journals and how its cases' attempts ended kept, and the parts that name this checkout's last run, the checks it entered and the record it
 * started from dropped, because that run is not the taker's. Every crossing — a seed, a fetch, a share — goes
 * through here.
 *
 * The journals cross because every crossing is one a person made: a seed is
 * the same machine's worktree, and a share or a carry names the Eyes section
 * among what it uploads before it does (spec 0094). A section this build
 * cannot read is dropped at the crossing, as an index that does not read is,
 * so no run over the taken record meets it. The attempts cross on the same
 * terms: they say what the index's cases did in the run that recorded them.
 */
export function sharedRecord(record: Uint8Array): Uint8Array {
  const { index, before, last, eyes, attempts, base, readings, checks } = caseSectionsOf(record);
  const readable = eyes !== undefined && readableEyes(eyes) !== undefined;
  const tried = attemptsKept(attempts, index);
  if (before === undefined && last === undefined && base === undefined && checks === undefined && (eyes === undefined || readable) && (attempts === undefined || tried)) return record;
  return withCaseSections(record, {
    ...(index === undefined ? {} : { index }),
    ...(readable ? { eyes } : {}),
    ...(tried ? { attempts } : {}),
    ...(readings === undefined ? {} : { readings }),
  });
}

/** Whether the record at `coverageFile` carries Eyes journals, read off its header alone. */
export function keepsEyes(coverageFile: string): boolean {
  return sectionsAt(coverageFile)?.some((section) => section.name === PARTS.eyes) === true;
}

function isCasePart(name: string): boolean {
  return (Object.values(PARTS) as string[]).includes(name);
}

interface Opened {
  readonly header: Header;
  read(section: Section): Uint8Array;
}

/** The physical directory shared by case reads and storage inspection. */
function directoryOf(file: Bytes): { readonly header: Header; readonly base: number } {
  const directory = directoryIn(file);
  if (directory === undefined) throw invalid();
  return directory;
}

/**
 * The directory `file` frames, or `undefined` where its header does not read:
 * the one test of a header, so the header readers answer as the record readers
 * do.
 */
function directoryIn(file: Bytes): { readonly header: Header; readonly base: number } | undefined {
  if (file.length < 4) return undefined;
  const head = file.read(0, 4);
  const headerLength = Buffer.from(head.buffer, head.byteOffset, head.byteLength).readUInt32LE(0);
  if (headerLength > file.length - 4) return undefined;
  const header = framedHeader(Buffer.concat([head, file.read(4, 4 + headerLength)]));
  if (header === undefined) return undefined;
  const base = 4 + headerLength;
  return validSections(header.sections, file.length - base) ? { header, base } : undefined;
}

function opened(file: Bytes): Opened {
  const { header, base } = directoryOf(file);
  const unknown = header.sections.find((section) => !KNOWN.has(section.name));
  if (unknown !== undefined) {
    throw new UnknownSection(unknown.name);
  }
  return {
    header,
    read: (section) => file.read(base + section.offset, base + section.offset + section.length),
  };
}

function partsOf(file: Opened, wanted: readonly (keyof CaseSections)[] = ALL): CaseSections {
  const parts: { -readonly [part in keyof CaseSections]: Uint8Array } = {};
  for (const part of wanted) {
    const section = file.header.sections.find((candidate) => candidate.name === PARTS[part]);
    if (section !== undefined) parts[part] = file.read(section);
  }
  return parts;
}
