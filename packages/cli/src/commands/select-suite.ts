/**
 * The one answer every caller of the selection reads: `variance select`, which
 * formats it, and a runner's seam, which drops what it may skip.
 *
 * The reading is the decision in [`select.ts`](./select.ts), cut to a leg by
 * [`select-leg.ts`](./select-leg.ts). The answer a runner acts on is that
 * reading as sets of repository-relative test files: which the record holds
 * whole, and which of those no changed line reached. How a runner names,
 * matches or shards a file is its seam's question, never this one's.
 */

import type { Relations } from '@variance-authority/core/relate';
import type { SuiteSelection } from '@variance-authority/sense/suites';
import { inLeg, type Leg } from './select-leg.js';
import { fellTo } from './select-local.js';
import { skippableTests, type SelectInput, type TestSelection } from './select.js';

/** What `selectSuite` is asked: the checkout, the base, the suite and the leg. */
export interface SuiteRequest {
  /** A directory inside the checkout whose record and change are read. */
  readonly root: string;
  /** Where to measure from when the record names no commit of its own. */
  readonly since?: string;
  /** Whose record is read, when more than one suite is declared. */
  readonly suite?: string;
  /** One leg of the selection, by import hops from the change. */
  readonly atDistance?: Leg;
  /**
   * The hops of every wave this shard runs, when `beneath` or handed a
   * `reading`: each wave places them as one, so the waves together take the
   * part the run's plan priced. Absent, a wave is placed alone.
   */
  readonly placeAtDistance?: { readonly from: number; readonly to: number };
  /** A journey file, or a snapshot by path, to read instead of the recorded one. */
  readonly execution?: string;
  /**
   * The reading another process made and handed on, by path (`select-hand.ts`):
   * cut to the leg and placement asked, with no change read here. One that
   * cannot be read throws.
   */
  readonly reading?: string;
  /** Where to write the reading made here, for the shards of the run (`select-hand.ts`). */
  readonly hand?: string;
  /** The planner's timing read, including when it found no snapshot. */
  readonly placementRead?: { readonly read: string | undefined };
  /**
   * The snapshot a caller in this process already answered from, by path:
   * read as the record of `suite`, whose declared configuration still selects,
   * so one invocation asks one record and looks for no other.
   */
  readonly record?: string;
  /** The change, handed in as a patch file; `-` is stdin. */
  readonly diff?: string;
  /**
   * The change, handed in as patch text by a caller in this process, read as
   * `diff` is: a question about one file asks the selection of that file's
   * entry alone (`wholeEntry`).
   */
  readonly change?: string;
  /** The file graph, when the caller has read it already: one invocation reads it once. */
  readonly relations?: Relations;
  readonly noGit?: boolean;
  /**
   * `case` also names, in each test file that runs, the cases that ran none of
   * the change (`SuiteSelection.cases`). The file is the grain when absent.
   */
  readonly grain?: 'file' | 'case';
  /**
   * A local seam: a reading the record cannot answer runs only the changed
   * files' importers, by the source index, and names the rest, instead of
   * running every test file (`select-local.ts`). Asked by name: a gate never
   * sets it.
   */
  readonly local?: boolean;
  /**
   * Read the record under this checkout's own, as one shard of a run does: it
   * selects from the record it was handed, never from what it or an earlier
   * wave of it ran, so every shard and wave cut the same selection.
   */
  readonly beneath?: boolean;
  /**
   * The pull request's tested commit, which a merge queue merged onto
   * `since`: what only one side of the merge reaches is skipped
   * (`select-tested.ts`). Read only beside `since`.
   */
  readonly ranAt?: string;
  /**
   * A ceiling, in seconds of recorded test time, that the selection is cut to:
   * the edit loop's, never a gate's (`select-budget.ts`). Without `atDistance`,
   * only the changed files' own tests are taken.
   */
  readonly budget?: number;
  /** When supplied, restrict the budget, and the edits it admits outside it, to these repository-relative test files. */
  readonly collected?: readonly string[];
}

function placingOf(span: TestSelection): NonNullable<SuiteSelection['placing']> {
  return { skip: new Set(span.skip), ...(span.only === undefined ? {} : { only: new Set(span.only) }) };
}

/** The selection, with the whole reading it was cut from, for a caller that prints it. */
export interface SuiteReading extends SuiteSelection {
  readonly reading: TestSelection;
  /**
   * Changed paths a budget admits outside its ceiling, for the runner to keep
   * those it collects, in a readable reading or a local `before` one.
   */
  readonly changed?: readonly string[];
}

/** The reading, fallen to `fell` when it widened and one is given, cut to the leg asked for, as sets. */
export function suiteOf(input: SelectInput, atDistance: Leg | undefined, local = false): SuiteReading {
  const read = skippableTests(input);
  const base = local && input.fell !== undefined && read.widened !== undefined ? fellTo(read, input.fell) : read;
  const reading = inLeg(base, input, atDistance);
  const edited = reading.distances !== undefined || (local && input.ground.kind === 'before') ? input.edited : undefined;
  const whole = input.ground.kind === 'read' ? input.ground.narrowing.whole : [];
  return {
    ...suiteAnswer(reading, whole, edited),
    // The waves the shard was told it runs read one selection, and place it as one.
    ...(atDistance?.placing === undefined ? {} : { placing: placingOf(inLeg(base, input, { ...atDistance.placing, partition: true })) }),
  };
}

/** The planner's answer as the sets the runner uses for admission. */
export function suiteAnswer(reading: TestSelection, whole: readonly string[], edited?: readonly string[]): SuiteReading {
  const left = reading.fell?.left ?? reading.left ?? [];
  return {
    whole: new Set(whole),
    ...(edited === undefined ? {} : { changed: edited }),
    skip: new Set(reading.skip),
    ...(reading.widened === undefined ? {} : { declined: reading.widened }),
    ...(left.length === 0 ? {} : { left: new Set(left) }),
    ...(reading.only === undefined ? {} : { only: new Set(reading.only) }),
    // A fallen reading prints no `declined`, so the seam says why the record could not narrow first.
    notes: reading.fell === undefined ? reading.notes : [reading.because, ...reading.notes],
    reading,
  };
}
