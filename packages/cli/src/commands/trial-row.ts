// compass: variance-authority.reach
/** One run of a selection trial: what selection would have run, computed before the tests, and what the whole suite then did. */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { AskedEnvironment } from '@variance-authority/sense/selection-run';
import { hostRunOf } from '../host-run.js';
import type { TestSelection } from './select.js';

/** The part of `select --format json` a trial reads. The row keeps the whole answer. */
export type TrialSelection = Pick<TestSelection, 'skip' | 'widened' | 'fell' | 'unread'>;

export interface TrialFailure {
  readonly file: string;
  /** Empty when the record names no case that failed: the file never finished, and may never have started. */
  readonly cases: readonly string[];
}

/** The row before the tests. */
export interface TrialStart {
  readonly format: 1;
  /** The version that computed the selection. */
  readonly version: string;
  readonly suite: string;
  /** The pull request, and absent outside one. */
  readonly pull?: number | undefined;
  readonly head?: string | undefined;
  /** When the selection was computed, before any test ran. */
  readonly at: string;
  readonly selection?: TrialSelection;
  /** Why no selection could be computed; the whole suite would run. */
  readonly refused?: string;
}

interface Ran {
  /** Each test file that ran, with its time in ms, or null where none was recorded. */
  readonly ran: Readonly<Record<string, number | null>>;
  readonly failed: readonly TrialFailure[];
}

/** What the tests did, or why that could not be read. */
export type TrialOutcome = Ran | { readonly unread: string };

export type TrialRow = TrialStart & TrialOutcome;

/** A row that says both what selection would have run and what ran. */
export type KeptRow = TrialStart & Ran;

export const isKept = (row: TrialRow): row is KeptRow => 'ran' in row;

/** The variable that asks a runner for a selection. */
export const SINCE = 'VARIANCE_AUTHORITY_SINCE';

/** What makes a runner run less than the test files a selection chooses, and the variable that asks for it. */
const NARROWED = [['grain', 'VARIANCE_AUTHORITY_GRAIN'], ['atDistance', 'VARIANCE_AUTHORITY_AT_DISTANCE'], ['budget', 'VARIANCE_AUTHORITY_BUDGET']] as const;

/**
 * Why the trial does not count a run that asks for this selection, and
 * undefined when it does. One that narrows the selection further is not
 * counted: a failure in a test cut that way would be counted as one selection
 * runs, and the report would say selection misses less than it does.
 */
export function uncounted(asked: AskedEnvironment | undefined, env: NodeJS.ProcessEnv): string | undefined {
  if (asked === undefined) return `selection is off: ${SINCE} is not set`;
  const attempt = hostRunOf(env).attempt ?? '1';
  if (attempt !== '1') return `it is attempt ${attempt}, which selects from a record that already holds the first attempt's failures`;
  const cut = NARROWED.find(([field]) => asked[field] !== undefined)?.[1];
  return cut === undefined ? undefined : `${cut}=${env[cut]} runs less than the test files selection chooses, and a trial counts whole files: unset it for the trial`;
}

/** What the tests did, from what their record says ran and the exit of the command. */
export function outcomeOf({ ran, failed }: { readonly ran: ReadonlyMap<string, number | null>; readonly failed: readonly TrialFailure[] }, exit: number): TrialOutcome {
  if (ran.size === 0) return { unread: 'the tests left no record of this run at its commit; a run over uncommitted edits is not one' };
  if (exit !== 0 && failed.length === 0) return { unread: `the test command ended with exit code ${exit} and the record names no test that failed` };
  // A filter by name leaves a file unfinished too, and a command that passed over no failed test says that is all it was.
  const passed = exit === 0 && failed.every(({ cases }) => cases.length === 0);
  return { ran: Object.fromEntries(ran), failed: passed ? [] : failed.map(({ file, cases }) => ({ file, cases })) };
}

/** The artifact a run keeps its row in. */
export const trialArtifact = (suite: string): string => `variance-trial-${suite}`;

/** Why selection could not answer from the record, and whether it then takes the whole suite or the tests that import the change. */
export function fellBack({ selection, refused }: TrialStart): { readonly to: 'suite' | 'imports'; readonly why: string } | undefined {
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
