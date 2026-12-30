import { openSegment, stringReader, validateOffsets, type OpenSegment } from '@variance-authority/core/segment';
import type { UseKind } from '@variance-authority/package/help';

/**
 * The layout of the questions' store, as `help_store.rs` in the sense addon
 * writes it: segments in the source index's framing, under one format name,
 * which a manifest beside the index names (`help_store_files.rs`). The rows
 * hold the value and the search over it; a layer over them, when there is
 * one, is merged with them before they reach this reader
 * (`help_store_merge.rs`). The head holds only the
 * generation they belong to — a small dictionary and one id per field — so
 * whether a published store is current is read off that small file, and a
 * restamp writes that file alone.
 */

/** `FORMAT` and `VERSION` in `help_store.rs`. */
const FORMAT = 'variance-authority-help-store';
const VERSION = 13;
const WHAT = 'help store';

export const USE_KINDS: readonly UseKind[] = ['source', 'test', 'story'];
export const THROUGH = [undefined, 'dynamic', 'namespace'] as const;

/** The generation a published store belongs to, read off its head. */
export interface StoreHead {
  /** The workspace root the value was read from. */
  readonly root: string;
  /** Repository root every recorded file is relative to. */
  readonly graphRoot: string;
  readonly graphDigest: string;
  readonly generatedAt: string;
  /**
   * When the read behind the value began, before any of it was read: a file
   * written before this is in the value, and one written after it may not be. A
   * refresh of listed files keeps the time of the read it refreshed, because it
   * read nothing else, so a file it listed counts as written after. `generatedAt`
   * is taken after the read, so it says neither.
   */
  readonly readStartedAt: string;
  /** Names the export list. Over a layer, a digest of the one under it and of the layer's rows, so equal lists published differently may differ. */
  readonly exportedDigest: string;
  /** The source manifest the value describes; absent when the value was read another way. */
  readonly indexDigest?: string;
  /** The package manifests the value was joined against, as `packagesDigest` states them. */
  readonly packagesDigest?: string;
}

/**
 * The fields `head` holds, in its order. `forwardsDigest` is a slot no store
 * writes any more, kept so a store of this version still opens.
 */
const HEAD_FIELDS = [
  'root', 'graphRoot', 'graphDigest', 'generatedAt', 'readStartedAt', 'exportedDigest', 'forwardsDigest', 'indexDigest', 'packagesDigest',
] as const;
type HeadFields = Partial<Record<(typeof HEAD_FIELDS)[number], string>>;

/** The head's fields, read off its three columns alone. */
function fieldsOf(segment: OpenSegment): HeadFields {
  const ids = segment.u32('head');
  if (ids.length !== HEAD_FIELDS.length) throw segment.reject();
  const { optional } = stringReader(segment.u8('head.blob'), segment.u32('head.off'), segment.reject);
  const fields: HeadFields = {};
  HEAD_FIELDS.forEach((field, at) => {
    const value = optional(ids[at]!);
    if (value !== undefined) fields[field] = value;
  });
  return fields;
}

function generationOf(fields: HeadFields): StoreHead | undefined {
  const { root, graphRoot, graphDigest, generatedAt, readStartedAt, exportedDigest, indexDigest, packagesDigest } = fields;
  if (
    root === undefined || graphRoot === undefined || graphDigest === undefined
    || generatedAt === undefined || readStartedAt === undefined || exportedDigest === undefined
  ) return undefined;
  return {
    root, graphRoot, graphDigest, generatedAt, readStartedAt, exportedDigest,
    ...(indexDigest === undefined ? {} : { indexDigest }),
    ...(packagesDigest === undefined ? {} : { packagesDigest }),
  };
}

/** The generation the head segment `bytes` states; absent for a store encoded in memory, which states none. */
export function storeHeadOf(bytes: Uint8Array): StoreHead | undefined {
  return generationOf(fieldsOf(openSegment(FORMAT, VERSION, bytes, WHAT)));
}

/** The sections of one store's rows, read in place, with the string pool every row refers to. */
export interface Sections {
  readonly bytesOf: (name: string) => Buffer;
  readonly u32: (name: string) => Uint32Array;
  /** The pooled string `id` names. */
  readonly string: (id: number) => string;
  /** The same, absent for an id that names none. */
  readonly maybe: (id: number | undefined) => string | undefined;
  /** The rows `key` owns, read off an offset column. */
  readonly slice: (off: Uint32Array, rows: Uint32Array, key: number) => Uint32Array;
}

/** The sections of one store's rows, read in place. Throws on anything that is not this format and version. */
export function sectionsOf(bytes: Uint8Array): Sections {
  const segment = openSegment(FORMAT, VERSION, bytes, WHAT);
  const bytesOf = (name: string): Buffer => {
    const held = segment.u8(name);
    return Buffer.from(held.buffer, held.byteOffset, held.byteLength);
  };
  checkOffsets(segment);
  const { text, optional } = stringReader(segment.u8('strings.blob'), segment.u32('strings.off'), segment.reject);
  const maybe = (id: number | undefined): string | undefined => (id === undefined ? undefined : optional(id));
  const slice = (off: Uint32Array, rows: Uint32Array, key: number): Uint32Array =>
    rows.subarray(off[key] ?? 0, off[key + 1] ?? 0);
  return { bytesOf, u32: (name) => segment.u32(name), string: text, maybe, slice };
}

/**
 * Every offset column, checked against the rows it is read for and the column
 * it points into, so a damaged store is refused when it opens rather than read
 * as a plausible value: an opening whose entry range ran short would say a
 * published name is not published. The dictionaries' offsets are checked by
 * `stringReader`.
 */
function checkOffsets(segment: OpenSegment): void {
  const { u8, u32, reject } = segment;
  const rows = (name: string): number => u32(name).length;
  const into = (off: string, target: number, count: number): void => validateOffsets(u32(off), target, count, reject);
  const names = rows('names.name');
  const pub = rows('pub.name');
  const exp = rows('exp.name');
  const openings = rows('open.subpath');
  const deep = rows('deep.specifier');
  // A lowercase blob holds its rows with a NUL between them, and its offsets
  // count one after the last row too, which the blob does not write.
  const separated = (off: string, blob: string, count: number): void =>
    into(off, u8(blob).length + (count === 0 ? 0 : 1), count);
  separated('names.lowerOff', 'names.lower', names);
  into('names.pubOff', rows('names.pub'), names);
  into('names.expOff', rows('names.exp'), names);
  separated('pub.docLowerOff', 'pub.docLower', pub);
  separated('exp.docLowerOff', 'exp.docLower', exp);
  into('pkg.openOff', openings, rows('pkg.name'));
  into('open.entryOff', pub, openings);
  validateOffsets(Uint32Array.of(0, ...u32('deep.groups')), deep, 3, reject);
  const terms = u32('terms.off').length - 1;
  into('terms.off', u8('terms.blob').length, terms);
  for (const list of ['name', 'pub', 'exp', 'pubSig', 'expSig']) into(`terms.${list}Off`, rows(`terms.${list}`), terms);
  // The use rows are written in four runs, each starting where the one before
  // ended: the sites, the uses through a default, an opening's whole uses, and
  // the names a deep import takes.
  let start = 0;
  for (const [off, count] of [['pub.sitesOff', pub], ['pub.tdOff', pub], ['open.wholeOff', openings], ['deep.namesOff', deep]] as const) {
    const column = u32(off);
    const end = column[column.length - 1] ?? start;
    validateOffsets(column.map((at) => at - start), end - start, count, reject);
    start = end;
  }
  if (start !== rows('use.by')) throw reject();
}

/**
 * The row of the ascending offsets `off` that starts at or before `at`: the
 * last such, so a row that owns nothing is passed over.
 */
export function rowAt(off: Uint32Array, at: number): number {
  let low = 0;
  let high = off.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >>> 1;
    if ((off[middle] ?? 0) <= at) low = middle;
    else high = middle - 1;
  }
  return low;
}
