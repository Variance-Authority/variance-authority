// compass: variance-authority.reach
/** One run of a selection trial: what selection would have run, computed before the tests, and what the whole suite then did. */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { TestSelection } from './select.js';

/** The part of `select --format json` a trial reads. The row keeps the whole answer. */
export type TrialSelection = Pick<TestSelection, 'skip' | 'widened' | 'fell' | 'unread'>;

export interface TrialFailure {
  readonly file: string;
  /** Empty when the record names no case that failed: the file never finished, and may never have started. */
  readonly cases: readonly string[];
}

/** A row with neither `ran` nor `unread` is of a run that ended before its tests did. */
export interface TrialRow {
  readonly format: 1;
  /** The version that computed the selection. */
  readonly version: string;
  readonly suite?: string | undefined;
  /** The pull request, and absent outside one. */
  readonly pull?: number | undefined;
  readonly head?: string | undefined;
  /** When the selection was computed, before any test ran. */
  readonly at: string;
  readonly selection?: TrialSelection;
  /** Why no selection could be computed; the whole suite would run. */
  readonly refused?: string;
  /** Each test file that ran, with its time in ms, or null where none was recorded. */
  readonly ran?: Readonly<Record<string, number | null>>;
  readonly failed?: readonly TrialFailure[];
  /** Why what ran could not be read. */
  readonly unread?: string;
}

/** A row that says both what selection would have run and what ran. */
export type KeptRow = TrialRow & Required<Pick<TrialRow, 'ran' | 'failed'>>;

export const isKept = (row: TrialRow): row is KeptRow => row.ran !== undefined && row.failed !== undefined;

/** The artifact a run keeps its row in, which the review action spells too. */
export const trialArtifact = (suite: string): string => `variance-trial-${suite}`;

/** Why selection could not answer from the record, and whether it then takes the whole suite or the tests that import the change. */
export function fellBack({ selection, refused }: TrialRow): { readonly to: 'suite' | 'imports'; readonly why: string } | undefined {
  if (selection === undefined) return { to: 'suite', why: refused ?? 'no selection was computed' };
  if (selection.widened !== undefined) return { to: 'suite', why: selection.widened };
  return selection.fell === undefined ? undefined : { to: 'imports', why: selection.fell.from };
}

export interface Tally {
  readonly files: number;
  readonly skipped: number;
  readonly ms: number;
  readonly skippedMs: number;
  readonly untimed: number;
}

/** What ran, and how much of it selection would have skipped. */
export function tallyOf({ ran, selection }: KeptRow): Tally {
  const skip = new Set(selection?.skip);
  const tally = { files: 0, skipped: 0, ms: 0, skippedMs: 0, untimed: 0 };
  for (const [file, ms] of Object.entries(ran)) {
    const skipped = skip.has(file);
    tally.files += 1;
    if (skipped) tally.skipped += 1;
    if (ms === null) tally.untimed += 1;
    else {
      tally.ms += ms;
      if (skipped) tally.skippedMs += ms;
    }
  }
  return tally;
}

/** The files with a failed case that selection would have skipped, in code-unit order. */
export function missedIn({ failed, selection }: KeptRow): readonly TrialFailure[] {
  const skip = new Set(selection?.skip);
  return failed.filter(({ file, cases }) => cases.length > 0 && skip.has(file)).sort((left, right) => codeUnitOrder(left.file, right.file));
}

/** The files selection would have skipped that a failed run did not finish: one that threw in a hook or while it loaded, or one a stop at the first failure left unrun. Whether they fail is not known. */
export function unknownIn({ ran, failed, selection }: KeptRow): readonly string[] {
  if (failed.length === 0) return [];
  const unfinished = new Set(failed.flatMap(({ file, cases }) => (cases.length === 0 ? [file] : [])));
  return (selection?.skip ?? []).filter((file) => unfinished.has(file) || !Object.hasOwn(ran, file)).sort(codeUnitOrder);
}
