import type { BlockKind } from '../instrument/index.js';
import { packBlob, packBytes, packWords } from './columns.js';
import { LAYOUT } from './record-layout.js';

/**
 * How a snapshot is laid out: what it versions, which sections it holds, and
 * when a column is worth storing as runs.
 *
 * A section is a column and nothing else — no lengths interleaved with values,
 * no record boundaries — so the index at the head of the file is the whole of
 * what a reader has to parse before it can address any of them.
 */

/**
 * The snapshot's own version: what `TestCoverage` means, which a producer
 * states and a merge carries.
 */
export const MODEL = LAYOUT.coverage.model;

/**
 * The byte layout's version, which moves when the model does not. Every added
 * section moves it: a reader that finds a section missing fails where it
 * addresses it, so an older file would read as corrupt rather than as old. Runs
 * stored as zstd, the sections of what loaded a region, and the pooled sets of
 * tests each moved it and left the layout before unreadable.
 *
 * A section whose absence is a fact nobody reported keeps the layout before it
 * readable, opened with that fact absent: `tests.duration` (the JVM agent still
 * writes that layout), the cases of spec 0094 (a record that kept none),
 * `tests.phases` (a runner that reported none), and `modules.blob` (rows that
 * name no text by its git blob, so which text they ran is not known).
 */
export const FORMAT = LAYOUT.coverage.format;

/** The layout before `tests.watch`, read as one whose run watched no test file start a program. */
export const UNWATCHED_FORMAT = LAYOUT.coverage.unwatched;

/** The layout before `tests.lane`, read as one whose runner gave no worker lane. */
export const UNLANED_FORMAT = LAYOUT.coverage.unlaned;

/** The layout before `tests.start`, read as one whose runner gave no start time. */
export const UNSTARTED_FORMAT = LAYOUT.coverage.unstarted;

/** The layout before `modules.blob`, read as one that named no text by its git blob. */
export const UNKEYED_FORMAT = LAYOUT.coverage.unkeyed;

/** The layout before `tests.phases`, read as one whose runner reported no phases. */
export const UNPHASED_FORMAT = LAYOUT.coverage.unphased;

/** The layout before the case sections, read as a record that kept no cases. */
export const UNCASED_FORMAT = LAYOUT.coverage.uncased;

/** The layout before `tests.duration`, read as one whose runner reported no durations. */
export const UNTIMED_FORMAT = LAYOUT.coverage.untimed;

/** The layouts a reader opens. */
export function readableFormat(version: unknown): version is number {
  return version === FORMAT || version === UNWATCHED_FORMAT || version === UNLANED_FORMAT || version === UNSTARTED_FORMAT || version === UNKEYED_FORMAT || version === UNPHASED_FORMAT || version === UNCASED_FORMAT || version === UNTIMED_FORMAT;
}

const ALIGNMENT = LAYOUT.alignment;
/** The owner word of a region no other region holds. */
export const NO_OWNER = LAYOUT.coverage.noOwner;

/**
 * A test file whose runner reported no duration. Not zero: zero milliseconds is
 * a duration a runner can report, and a file nobody timed did not cost nothing.
 */
export const NO_DURATION = LAYOUT.coverage.noDuration;

/**
 * The word `tests.duration` holds for a duration: whole milliseconds, as the
 * runner reported them to the nearest one. A value no runner could have meant —
 * negative, not finite, or too large for the column — is stored as absent.
 */
export function durationWord(duration: number | undefined): number {
  if (duration === undefined || !Number.isFinite(duration) || duration < 0) return NO_DURATION;
  const whole = Math.round(duration);
  return whole >= NO_DURATION ? NO_DURATION : whole;
}

/** Two words for an epoch millisecond start; a value no clock could have meant is absent. */
export function startWords(start: number | undefined): readonly [number, number] {
  if (start === undefined || !Number.isSafeInteger(start) || start < 0) return [NO_DURATION, NO_DURATION];
  return [start % 2 ** 32, Math.floor(start / 2 ** 32)];
}

/**
 * Stored as runs above this, and as it is below it.
 *
 * Run coding is worth its decompression on the columns that dominate a
 * repository-sized snapshot and worth nothing on the ones that hold a handful
 * of rows, where the run index alone would be most of the section.
 */
const PACK_ABOVE = LAYOUT.packAbove;

/** The sections of the layouts after `UNWATCHED_FORMAT`: what each test file started. */
export const STARTED = LAYOUT.coverage.started;
export const STARTED_SECTIONS: readonly string[] = Object.values(STARTED);

/** The section naming the record a run started from. */
export const BASE = LAYOUT.coverage.parts.find(([part]) => part === 'base')![1];

/** The word a start holds for a program no file names. */
export const NO_PROGRAM = LAYOUT.coverage.noProgram;

/** Every section the file holds, in the order it holds them. */
export const NAMES: readonly string[] = LAYOUT.coverage.sections.filter((name) =>
  name !== LAYOUT.coverage.duration && name !== LAYOUT.coverage.phases && name !== LAYOUT.coverage.start && name !== LAYOUT.coverage.lane && name !== LAYOUT.coverage.blob && !STARTED_SECTIONS.includes(name));

/** The section the layouts after `UNTIMED_FORMAT` added: one word a test, see {@link NO_DURATION}. */
export const DURATION = LAYOUT.coverage.duration;

/**
 * The section the layouts after `UNPHASED_FORMAT` added: {@link PHASE_NAMES}
 * words a test, each a duration as `tests.duration` holds one.
 */
export const PHASES = LAYOUT.coverage.phases;

/**
 * The section the layouts after `UNSTARTED_FORMAT` added: two words a test, the
 * epoch millisecond the runner started its file, low word first, or
 * {@link NO_DURATION} in both where it gave none.
 */
export const START = LAYOUT.coverage.start;

/**
 * The section the layouts after `UNLANED_FORMAT` added: one word a test, the
 * worker lane the runner ran its file on (`testInfo.parallelIndex`), or
 * {@link NO_DURATION} where it gave none.
 */
export const LANE = LAYOUT.coverage.lane;

/** The word `tests.lane` holds for a lane; a value no runner could have meant is absent. */
export function laneWord(lane: number | undefined): number {
  return lane === undefined || !Number.isSafeInteger(lane) || lane < 0 || lane >= NO_DURATION ? NO_DURATION : lane;
}

/**
 * The section the layouts after `UNKEYED_FORMAT` added: one word a module, the
 * dictionary id of git's name for the text `modules.source` digests, as the
 * landing read it from the commit or the working tree, or {@link NO_BLOB} where
 * the landing could not name it.
 */
export const BLOB = LAYOUT.coverage.blob;

/** A module recorded without the git name of its text: absent, never an empty name. */
export const NO_BLOB = LAYOUT.coverage.noBlob;

/** The phases of a test file, its cases last, in the order a test's words in {@link PHASES} hold them. */
export const PHASE_NAMES = LAYOUT.coverage.phaseNames;

export interface Section {
  readonly name: string;
  readonly offset: number;
  readonly length: number;
  readonly width: 1 | 4;
  /** Rows the section decodes to; present only when it is stored as runs. */
  readonly rows?: number;
}

export interface Header {
  readonly version: number;
  readonly sections: readonly Section[];
}

/** A column as it goes to the file: the bytes it would be, and the runs it becomes. */
export interface Stored {
  readonly plain: Buffer;
  readonly rows: number;
  readonly packed?: Buffer;
  /** Bytes one row occupies, which is the element width of the array it came from. */
  readonly width: 1 | 4;
}

/**
 * The wire encoding of a block kind: a kind's position in this list is the byte
 * `blocks.kind` holds for it. The order is append-only — move a member and every
 * artifact an older build wrote decodes into a different vocabulary.
 *
 * `BlockKind` owns the vocabulary and `record-layout.json` owns only its
 * numbering, which the native addon reads too. `record-layout.test.ts` holds
 * the union against the list, so a kind added to one and not the other fails
 * there; `kindId` refuses a kind the list does not number.
 */
export const BLOCK_KINDS: readonly BlockKind[] = LAYOUT.coverage.blockKinds;

export function kindId(kind: BlockKind): number {
  const id = BLOCK_KINDS.indexOf(kind);
  // Unreachable from a typed caller; a JavaScript one can still hand over anything.
  if (id < 0) throw new Error(`unknown coverage block kind: ${kind}`);
  return id;
}

/** A column, and the runs it becomes when there is enough of it for them to pay. */
export function column(values: Uint32Array | Uint8Array): Stored {
  const plain = bytes(values);
  const width = values instanceof Uint32Array ? 4 : 1;
  if (plain.length <= PACK_ABOVE) return { plain, rows: values.length, width };
  const packed = values instanceof Uint32Array ? packWords(values) : packBytes(values);
  return packed.length < plain.length
    ? { plain, rows: values.length, packed, width }
    : { plain, rows: values.length, width };
}

/** The blob, cut into runs on the string boundaries its offset column already holds. */
export function blob(values: Uint8Array, offsets: Uint32Array): Stored {
  const plain = bytes(values);
  if (plain.length <= PACK_ABOVE) return { plain, rows: values.length, width: 1 };
  const packed = packBlob(values, offsets);
  return packed.length < plain.length
    ? { plain, rows: values.length, packed, width: 1 }
    : { plain, rows: values.length, width: 1 };
}

export function sections(input: Readonly<Record<string, Stored>>, version = FORMAT): Buffer {
  const chunks: Buffer[] = [];
  const index: Section[] = [];
  let offset = 0;
  for (const [name, held] of Object.entries(input)) {
    const value = held.packed ?? held.plain;
    index.push({
      name,
      offset,
      length: value.length,
      width: held.width,
      ...(held.packed === undefined ? {} : { rows: held.rows }),
    });
    chunks.push(value);
    offset += value.length;
    const padding = aligned(offset) - offset;
    if (padding > 0) chunks.push(Buffer.alloc(padding));
    offset += padding;
  }
  const encoded = Buffer.from(JSON.stringify({ version, sections: index }), 'utf8');
  const headerLength = aligned(4 + encoded.length) - 4;
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32LE(headerLength);
  return Buffer.concat([prefix, encoded, Buffer.alloc(headerLength - encoded.length), ...chunks]);
}

/**
 * The header {@link sections} framed `bytes` with, or `undefined` when they are
 * not framed that way: a length that fits, then a JSON header naming a version
 * and its sections. Decided on the frame rather than on the first byte, which
 * is the low byte of that length and can be any value at all — `{` included.
 */
export function framedHeader(bytes: Uint8Array): Header | undefined {
  if (bytes.length < 4) return undefined;
  const length = Buffer.from(bytes.buffer, bytes.byteOffset, 4).readUInt32LE(0);
  if (length === 0 || length > bytes.length - 4) return undefined;
  try {
    const text = Buffer.from(bytes.buffer, bytes.byteOffset + 4, length).toString('utf8').replace(/\0+$/u, '');
    const header = JSON.parse(text) as { version?: unknown; sections?: unknown } | null;
    return typeof header?.version === 'number' && Array.isArray(header.sections) ? (header as Header) : undefined;
  } catch {
    return undefined;
  }
}

function bytes(array: Uint8Array | Uint32Array): Buffer {
  return Buffer.from(array.buffer, array.byteOffset, array.byteLength);
}

function aligned(value: number): number {
  return Math.ceil(value / ALIGNMENT) * ALIGNMENT;
}

export function validSections(sections: readonly Section[], available: number): boolean {
  if (!Array.isArray(sections) || sections.length === 0) return false;
  if (new Set(sections.map((section) => section.name)).size !== sections.length) return false;
  const ordered = [...sections].sort((left, right) => left.offset - right.offset);
  let end = 0;
  for (const section of ordered) {
    if (
      typeof section.name !== 'string' ||
      !Number.isSafeInteger(section.offset) ||
      !Number.isSafeInteger(section.length) ||
      section.offset < end ||
      section.offset % ALIGNMENT !== 0 ||
      section.length < 0 ||
      section.length > available - section.offset ||
      (section.width !== 1 && section.width !== 4) ||
      (section.rows !== undefined && (!Number.isSafeInteger(section.rows) || section.rows < 0))
    ) return false;
    end = section.offset + section.length;
  }
  return ordered[0]?.offset === 0;
}
