import { lastCaseRunOf } from './case-last-run.js';
import { caseSectionsOf } from './case-record.js';
import { recordDigest } from './record-digest.js';

/** The base of a run that read no record and was laid over none. */
export const NO_BASE = 'none';

const READS = Symbol.for('variance-authority.test-selection.reads');

/** What to do about a stop, for a shard the planner handed its reading. */
const HANDED_REMEDY =
  " The plan's reading names the record to split the files by, and this shard found another. Lay the plan's record with `variance carry receive` " +
  "before the shard's first pass. If a later pass still stops here, it reads the record an earlier pass wrote: run the shard in one pass.";

interface RunRead {
  readonly digest: string | undefined;
  readonly handed: boolean;
  readonly missingPlacement: boolean;
}

/**
 * Notes the record used to choose tests against the record the run lands in.
 * Distinct known reads always disagree. When the selection was cut from the
 * reading the planner handed on, no record is a read too: a shard that finds
 * none places by count, and one that finds a record places by time, so either
 * must be what the planner read.
 */
export function notingRead<T extends object, Args extends unknown[]>(
  landing: string,
  ask: (...args: Args) => Promise<T>,
  reader?: 'placement',
): (...args: Args) => Promise<T> {
  return async (...args) => {
    const got = await ask(...args);
    const { read: reported, handed: decoded } = got as { readonly read?: unknown; readonly handed?: true };
    const digest = typeof reported === 'string' ? reported : decoded === true ? NO_BASE : undefined;
    const missing = reader === 'placement' && digest === undefined;
    if (digest === undefined && !missing) return got;

    const reads = ((globalThis as { [READS]?: Map<string, RunRead> })[READS] ??= new Map<string, RunRead>());
    const previous = reads.get(landing);
    const handed = decoded === true || previous?.handed === true;
    const missingPlacement = missing || previous?.missingPlacement === true;
    const noted = previous?.digest ?? digest;
    const observed = handed && missingPlacement && noted !== NO_BASE ? NO_BASE : digest;
    if (noted !== undefined && observed !== undefined && noted !== observed) {
      throw new Error(
        `A shard's selection and placement must read the same record. The run landing in ${landing} started from ${noted} and ${observed}.${handed ? HANDED_REMEDY : ''}`,
      );
    }
    reads.set(landing, { digest: noted, handed, missingPlacement });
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
