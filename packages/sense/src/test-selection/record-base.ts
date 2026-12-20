import { createHash } from 'node:crypto';
import { closeSync, openSync, readSync } from 'node:fs';
import { lastCaseRunOf } from './case-last-run.js';
import { caseSectionsOf } from './case-record.js';

/** The base of a run that read no record and was laid over none. */
export const NO_BASE = 'none';

/**
 * A record as a base names it: the `sha256:` digest of its bytes. Not
 * `digestBytes`: its `v1:` digest keeps 32 hex digits, and the base is the
 * whole SHA-256, as `record_start.rs` reads it.
 */
export function recordDigest(bytes: Uint8Array): string {
  return digestOfChunks([bytes]);
}

/**
 * The record at `file` as a base names it, read from disk a mebibyte at a time.
 * The readers that choose tests by a record ask it through a descriptor and
 * never hold it whole, so the digest does not either: on a 77 MB record it
 * costs ~25 ms and a mebibyte, where reading it whole costs ~28 ms and 74 MiB.
 */
export function recordDigestAt(file: string): string {
  return digestOfChunks(chunksAt(file));
}

/** {@link recordDigest} of the bytes `chunks` yields, in order. */
function digestOfChunks(chunks: Iterable<Uint8Array>): string {
  const hash = createHash('sha256');
  for (const chunk of chunks) hash.update(chunk);
  return `sha256:${hash.digest('hex')}`;
}

/** What {@link chunksAt} reads at a time: a mebibyte. */
const READ_AT_ONCE = 1 << 20;

/** The bytes of `file`, a mebibyte at a time, each chunk valid until the next. */
function* chunksAt(file: string): Generator<Uint8Array> {
  const chunk = Buffer.allocUnsafe(READ_AT_ONCE);
  const fd = openSync(file, 'r');
  try {
    for (let got = readSync(fd, chunk); got > 0; got = readSync(fd, chunk)) yield chunk.subarray(0, got);
  } finally {
    closeSync(fd);
  }
}

const READS = Symbol.for('variance-authority.test-selection.reads');

interface RunRead {
  readonly digest: string | undefined;
  readonly queue: boolean;
  readonly missingPlacement: boolean;
}

type RecordReader = 'queue' | 'placement';

/**
 * Notes the record used to choose tests against the record the run lands in.
 * Distinct known reads always disagree. For a queue handoff, the planner's
 * placement and the shard's must also agree when either has no record.
 */
export function notingRead<T extends object, Args extends unknown[]>(
  landing: string,
  ask: (...args: Args) => Promise<T>,
  reader?: RecordReader,
): (...args: Args) => Promise<T> {
  return async (...args) => {
    const got = await ask(...args);
    const reported = (got as { readonly read?: unknown }).read;
    const digest = typeof reported === 'string' ? reported : reader === 'queue' ? NO_BASE : undefined;
    const missing = reader === 'placement' && digest === undefined;
    if (digest === undefined && !missing) return got;

    const reads = ((globalThis as { [READS]?: Map<string, RunRead> })[READS] ??= new Map<string, RunRead>());
    const previous = reads.get(landing);
    const queue = reader === 'queue' || previous?.queue === true;
    const missingPlacement = missing || previous?.missingPlacement === true;
    const noted = previous?.digest ?? digest;
    const observed = queue && missingPlacement && noted !== NO_BASE ? NO_BASE : digest;
    if (noted !== undefined && observed !== undefined && noted !== observed) {
      throw new Error(`A shard's selection and placement must read the same record. The run landing in ${landing} started from ${noted} and ${observed}.`);
    }
    reads.set(landing, { digest: noted, queue, missingPlacement });
    return got;
  };
}

/** Takes the record the run landing in `landing` chose its tests from, when it read one. */
export function takeReadFor(landing: string): string | undefined {
  const reads = (globalThis as { [READS]?: Map<string, RunRead> })[READS];
  const read = reads?.get(landing);
  reads?.delete(landing);
  return read?.digest;
}

/** Between the record a run read and the record it was laid over, in a base. */
const OVER = ' over ';

/**
 * Where a run started, as the record it writes names it in its `base` part:
 * the record its selection and its placement by time read, and the record it
 * was laid over, each `none` or a `sha256:` digest ({@link recordDigest}).
 * One of them alone when they are one record, so a run that read no record
 * and was laid over none names `none`; otherwise `<read> over <laid>`.
 *
 * The first run at a commit names them; a later run at that commit — the next
 * process of one shard — carries the base it finds, since what it reads and
 * lays over is what the shard itself wrote. Combining refuses shards that
 * name two reads, or two records laid over (`native/src/record_start.rs`).
 *
 * `previous` is the record the run is laid over, `commit` the commit the run
 * ran at, `covered` the commit of the coverage `previous` holds, which a
 * record whose runs kept no cases is at, and `read` the record the run read.
 */
export function recordBase(previous: Uint8Array | undefined, commit: string | undefined, covered: string | undefined, read?: string): Uint8Array {
  if (previous !== undefined) {
    const sections = caseSectionsOf(previous);
    const again = commit !== undefined && (lastCaseRunOf(sections)?.commit === commit || covered === commit);
    if (again && sections.base !== undefined) return sections.base;
  }
  const laid = previous === undefined ? NO_BASE : recordDigest(previous);
  const chose = read ?? NO_BASE;
  return Buffer.from(chose === laid ? laid : `${chose}${OVER}${laid}`);
}
