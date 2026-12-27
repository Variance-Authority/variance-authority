// compass: variance-authority.reach
/**
 * Which text of an asked file the run at a test's place ran over
 * (`testPlaces`), as the record says it: the digest its landing names, the
 * committed text where it stood, or, for the one run that wrote a snapshot
 * naming no commit, the snapshot's rows. Reading the texts is the caller's; this
 * reads only what it is handed.
 */

import { native, nativeRefusal } from '../addon.js';
import { digestString } from '../digest.js';
import type { Placement } from './placed.js';
import type { TestPlace } from './test-places.js';

/**
 * What one run ran over of one asked file: the held text, another, given when
 * it is found, none where the file did not exist, or why that is not known.
 */
export type RanOver = 'held' | NotHeld | { readonly unknown: string };

/**
 * What a run ran over of a file instead of its held text: another text, given
 * when it is found, with the name the evidence knows it by, or none. `rows`
 * marks the text a record's rows were cut from, by its git blob name, given
 * when the held text's placement read it.
 */
export type NotHeld = 'absent' | { readonly text: string | undefined; readonly name?: string; readonly rows?: true };

/**
 * The held text by its names, where nothing reads it to tell which text ran:
 * the git blob name the source index gives it, and its digest when the rows
 * a record cut from it name it, so a run naming that digest ran it.
 */
export interface HeldNames {
  readonly blob: string;
  readonly digest: string | undefined;
  /** Its own digest, where the text is in hand: a run whose landing names it ran it, rows or none, as a test file's do not. */
  readonly own?: string;
}

/** What telling which text a run ran over reads, read once for every run. */
export interface RanOverEvidence {
  /** Whether the checkout is in a git repository, so a committed text can be read. */
  readonly repository: boolean;
  /**
   * The committed text of each asked file at each run's commit, by the asked
   * name; a file the commit lacks is absent, and so is one held by name whose
   * commit holds the held text, which nothing reads.
   */
  readonly committed: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** The git blob name of each asked file at each run's commit. */
  readonly blobs: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** The asked files each run's commit does not hold, told from a text this clone lacks. */
  readonly absent: ReadonlyMap<string, ReadonlySet<string>>;
  /** Why git could not give an asked file's text at a run's commit, by commit and the asked name. */
  readonly refused: ReadonlyMap<string, ReadonlyMap<string, string>>;
  /** The text behind each digest a run names that the record keeps, read when a line or a function is asked. */
  readonly kept: ReadonlyMap<string, string>;
  /** When the run that wrote a snapshot naming no commit landed: its rows are the record of the texts it ran over. */
  readonly last: string | undefined;
  /** How each asked file's recorded lines stand in its held text, where the snapshot holds an instrumented row of it. */
  readonly placements: ReadonlyMap<string, Placement>;
  /** Under a precondition answer: the test files whose own digest of the file is of another text. */
  readonly ranOther: ReadonlyMap<string, readonly string[]> | undefined;
  /**
   * The git blob name of the text each asked file's rows were cut from, where
   * the record names one: the text the run that wrote a snapshot naming no
   * commit ran over.
   */
  readonly rows: ReadonlyMap<string, string>;
}

/**
 * The run that wrote a snapshot naming no commit: the record's latest landing,
 * outside a checkout, which names no texts, so the snapshot's rows are the
 * record of which text its cases ran over. An earlier landing's rows a later
 * run may have written over.
 */
export function readsTheSnapshot(run: TestPlace, last: string | undefined): boolean {
  return last !== undefined && run.commit === undefined && run.texts === undefined && run.assumed !== true && run.latest === last;
}

/**
 * Whether `run` ran over `held` of `file`, the text it ran over instead when
 * that is found, or why that is not known. A run whose record names its texts
 * ran over the one it names, else over the committed one, or over none where
 * its commit lacks the file; one observed without naming them ran over a text
 * the record does not know; one the record could not place, over a text it
 * cannot say; the one that wrote a snapshot naming no commit, over its rows'.
 *
 * The held text is told by its names: the digest the run names, the git blob
 * name its commit holds, the rows' digest. A text a run names is the one
 * a landing kept, else its commit's when that is the text it names, read from
 * history and never from disk, else not known.
 */
export function ranOver(run: TestPlace, test: string, file: string, held: HeldNames, evidence: RanOverEvidence, precondition: boolean): RanOver {
  if (run.assumed === true) return { unknown: `the record does not say where that run stood, so not which text of ${file} it ran over` };
  if (readsTheSnapshot(run, evidence.last)) return fromSnapshot(test, file, held, evidence, precondition);
  if (run.texts === undefined) return { unknown: `the runs record does not say which text of ${file} its runs there ran over` };
  const named = run.texts[file];
  if (named !== undefined) {
    const committed = run.commit === undefined ? undefined : evidence.committed.get(run.commit)?.get(file);
    return ranOverNamed(named, [held.digest, held.own], (digest) => evidence.kept.get(digest), [committed]);
  }
  const blob = run.commit === undefined ? undefined : evidence.blobs.get(run.commit)?.get(file);
  if (blob === held.blob) return 'held';
  const committed = run.commit === undefined ? undefined : evidence.committed.get(run.commit)?.get(file);
  if (committed !== undefined && blob !== undefined) return { text: committed, name: blob };
  if (run.commit !== undefined && evidence.absent.get(run.commit)?.has(file) === true) return 'absent';
  const refused = run.commit === undefined ? undefined : evidence.refused.get(run.commit)?.get(file);
  if (refused !== undefined) return { unknown: `git could not give the text of ${file} where that run stood: ${refused}` };
  // A run outside a checkout names no texts (`ranOverTexts`), so one that names them stood at a commit.
  return {
    unknown: evidence.repository
      ? `this clone holds no committed text of ${file} where that run stood`
      : `the checkout is in no git repository, so no committed text of ${file} can be read`,
  };
}

/**
 * What a run whose record names the text `named` ran over: the held text when
 * one of its digests, `held`, is the one named; else the text a landing kept,
 * or, where none kept it, the first of `committed` that is the one named. Never
 * read from disk, and with no text when none is it or the record names `null`,
 * so it is not known.
 */
export function ranOverNamed(
  named: string | null,
  held: readonly (string | undefined)[],
  kept: (digest: string) => string | undefined,
  committed: readonly (string | undefined)[],
): 'held' | { readonly text: string | undefined; readonly name?: string } {
  const addon = native();
  if (addon?.runHeld === undefined) throw new Error(`whether a run held a text is said by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  if (addon.runHeld(named, held)) return 'held';
  if (named === null) return { text: undefined };
  const text = kept(named) ?? committed.find((one) => one !== undefined && digestString(one) === named);
  return text === undefined ? { text: undefined } : { text, name: named };
}

/**
 * The text the snapshot's rows say `test` ran over: the held text when the
 * rows name it, else the rows' own, in hand where the held text's placement
 * read it; and a precondition's digest, which the record keeps per test file.
 */
function fromSnapshot(test: string, file: string, held: HeldNames, evidence: RanOverEvidence, precondition: boolean): RanOver {
  if (precondition) return evidence.ranOther?.get(file)?.includes(test) === true ? { text: undefined } : 'held';
  if (held.digest !== undefined) return 'held';
  const rows = evidence.rows.get(file);
  if (rows === undefined) return { unknown: `the record names no text of ${file} its rows were cut from` };
  return { text: evidence.placements.get(file)?.recorded, name: rows, rows: true };
}
