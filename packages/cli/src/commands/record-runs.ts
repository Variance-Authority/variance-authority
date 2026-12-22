// compass: variance-authority.reach
/**
 * The runs record a question reads: the one beside the snapshot it asks, read
 * once however many of its readers ask, with the checkout it is placed in.
 *
 * Sense owns the record's shape and its parse (`readCommitRuns`); finding the
 * file beside the snapshot `--execution` names and holding the read for the
 * length of one question is the command's. A record that cannot be read is a
 * value, not a throw, so each reader decides: a comparison refuses it
 * (`carriedOver`), and the place reading names it. Which run wrote the case
 * index last is the snapshot's own to say, and `lastRun` reads it there.
 */

import { caseSectionsAt, lastRunOf } from '@variance-authority/sense/cases';
import { readCommitRuns, type CommitRuns } from '@variance-authority/sense/commit-runs';
import { ranInPart, whatLanded, type RanInPart } from '@variance-authority/sense/record-upkeep';
import { topLevel } from './since.js';

/**
 * The runs record beside the record at `record`, with the checkout it is
 * placed in. A runs record that is there and cannot be read is held as
 * `unread`, not thrown.
 */
export interface RecordRuns {
  readonly record: string;
  /** The checkout's top level, absent when `root` is in none. */
  readonly repository?: string;
  /** Absent when no run has listed itself beside the record. */
  readonly runs?: CommitRuns;
  /** Why the runs record that is there does not read. */
  readonly unread?: Error;
}

/** {@link RecordRuns} for the record at `record`, never thrown. */
export async function runsOf(record: string, root: string): Promise<RecordRuns> {
  const repository = await topLevel(root);
  const at = { record, ...(repository === undefined ? {} : { repository }) };
  try {
    const runs = await readCommitRuns(record);
    return { ...at, ...(runs === undefined ? {} : { runs }) };
  } catch (error) {
    return { ...at, unread: error instanceof Error ? error : new Error(String(error)) };
  }
}

/** The one read of a record's runs a question makes, made when first asked for. */
export type RunsRead = () => Promise<RecordRuns>;

/** A {@link RunsRead} of the record at `record` that reads it once, however often it is asked. */
export function runsOnce(record: string, root: string): RunsRead {
  let read: Promise<RecordRuns> | undefined;
  return () => (read ??= runsOf(record, root));
}

/**
 * Which cases ran of each file the runs at `commit` ran in part, for every
 * comparison that asks. The landings are of the runs record's own commit, so
 * they answer for no other: `undefined` is not known, and an empty map is that
 * every file those runs ran, they ran whole.
 */
export function ranInPartAt(runs: Pick<CommitRuns, 'commit' | 'landings'> | undefined, commit: string | undefined): RanInPart | undefined {
  return runs === undefined || commit === undefined || runs.commit !== commit ? undefined : ranInPart(runs.landings);
}

/**
 * Which test files' cases the before layer holds for the runs at one commit,
 * by the run that wrote the case index last, or its file could not be read.
 */
export type RunsWrote =
  | {
    /** The last run's files when it ran at this commit, none when it did not, and the runs' own when no run named itself. */
    readonly compared: ReadonlySet<string>;
    readonly at?: string;
    /** The files the runs named that `compared` leaves out; absent when no run named itself. */
    readonly unwritten?: readonly string[];
    readonly unbased?: readonly string[];
    /** The files the runs ran only in part, with the cases they ran. */
    readonly inPart: RanInPart;
  }
  | { readonly lastRunUnread: string };

export async function runsWrote(from: string, runs: Pick<CommitRuns, 'commit' | 'landings'>): Promise<RunsWrote> {
  const last = lastRun(from);
  if (last === 'unreadable') return { lastRunUnread: from };
  const { files } = whatLanded(runs.landings);
  const inPart = ranInPartAt(runs, last === undefined ? runs.commit : last.commit) ?? new Map<string, ReadonlySet<string>>();
  if (last === undefined) return { compared: new Set(files), inPart };
  if (last.commit === undefined || last.commit !== runs.commit) return { compared: new Set(), unwritten: [...files], inPart };
  const written = new Set(last.files);
  const unbased = new Set(last.unbased ?? []);
  const compared = new Set(last.files.filter((test) => !unbased.has(test)));
  return {
    compared,
    inPart,
    ...(last.before === undefined ? {} : { at: last.before }),
    unwritten: files.filter((test) => !written.has(test)),
    ...(unbased.size === 0 ? {} : { unbased: [...unbased] }),
  };
}

/**
 * The run that wrote a record's case index last, without resolving its cases:
 * a comparison asks only which files it ran and at which commit. A record that
 * does not open is `unreadable`, as a run it names badly is.
 */
export function lastRun(record: string): ReturnType<typeof lastRunOf> {
  try {
    return lastRunOf(caseSectionsAt(record));
  } catch {
    return 'unreadable';
  }
}
