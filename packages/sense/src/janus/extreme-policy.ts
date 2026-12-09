// compass: variance-authority.reach
/**
 * What `protectionOf` is told rather than decides: which regions are broken
 * and how, how long a run may take, and what a run's end says of the break. The
 * mechanism runs the breaks; this is the policy it takes as a parameter.
 */

import type { RecordedAttempt } from '../test-selection/attempts-record.js';
import type { RegionOperator } from './break-text.js';
import type { FineOperator } from './fine-break.js';

/** What a run's own record says of the asked test after a break. */
export interface RunEnd {
  /** Whether the test stopped, undefined when the record does not say. */
  readonly stopped: boolean | undefined;
  /** Whether the test entered the broken region in that run. */
  readonly entered: boolean;
  /** The test's last attempt in that run, as the runner reported it; absent when the record kept none. */
  readonly last?: Pick<RecordedAttempt, 'ended' | 'message' | 'frame' | 'error'>;
  /** The asked test file, from the checkout's root, as a frame names it. */
  readonly asked?: string;
  /** Whether the run saw the function entered but not the broken site reached, as a fine break's run of its own does: a pass there says nothing of the break. */
  readonly unseen?: boolean;
  /** The files the asked tests' recording probes, entered or not, from the checkout's root: the code under test, never the test's side. */
  readonly sources?: ReadonlySet<string>;
}

/**
 * How a test that stopped under a break stopped: at the runner's limit where
 * the runner records one as its own, or at the nearest line of the checkout
 * that failed, which is the test's assertion or the code that crashed on what
 * the break gave.
 */
export type Stop = 'timedOut' | { readonly at: string };

/**
 * What the record answers for a region with no break run: no `expect` ran on the recorded pass of any test that
 * entered it, so a break is noticed only by a crash, or by an `expect` that pass did not reach.
 */
export type Prediction = 'noExpectRan';

/**
 * What the test did under a break that ran and was judged, read from where the
 * error its runner names was thrown, never from the error's name: `proven` when
 * on the test's side — the asked test file, a helper the record does not probe,
 * or a library alone, with no frame in the checkout — `noticed` when in a file
 * the record probes, which is the code crashing on what the break gave, and
 * `failed` when its runner names no error, so the failure is neither a check
 * nor shown to be none.
 */
export type Verdict = 'proven' | 'noticed' | 'failed' | 'survived' | 'notReached' | 'unjudged';

export interface ExtremePolicy {
  /** The kinds of region a break is made in, each with the breaks made in it, in the order they run. */
  readonly breaks: Readonly<Record<string, readonly RegionOperator[]>>;
  /** The fine breaks made in a function's own code, beside its region's. */
  readonly fine: readonly FineOperator[];
  /** Milliseconds the run with nothing broken may take before it is stopped. */
  readonly unbrokenDeadline: number;
  /** How long a break run of its own may take, scaled from how long the whole run took with nothing broken. */
  readonly deadline: { readonly factor: number; readonly floor: number };
  /** How long one test's attempt under a break may take in a run many tests share, scaled from that test's own clean attempt. */
  readonly attempt: { readonly factor: number; readonly floor: number };
  /** What a break's run end says of the break. */
  readonly verdict: (end: RunEnd) => Verdict;
  /** How the test stopped, for a run end whose verdict is `proven`, `noticed` or `failed`; undefined when its record does not say. */
  readonly stop: (end: RunEnd) => Stop | undefined;
  /**
   * Why a test's breaks cannot be judged, given whether it stopped in each run
   * with nothing broken, run at once as wide as the breaks; undefined when they
   * can be.
   */
  readonly leftOut: (stopped: readonly (boolean | undefined)[], exit: number) => string | undefined;
  /**
   * What a test's last recorded attempt answers for a region it entered, with
   * no break of it run; undefined when the attempt answers nothing.
   */
  readonly predicted: (last: Pick<RecordedAttempt, 'ended' | 'assertions'> | undefined) => Prediction | undefined;
  /** Whether the record kept too little of a test's last attempt for `predicted` to read, so the answer counts it apart. */
  readonly uncounted: (last: Pick<RecordedAttempt, 'ended' | 'assertions'> | undefined) => boolean;
}

/** The policy `variance proves` asks with: the four kinds of region whose break skips code, each broken every way its kind allows, every fine break of a function's own code, five times the unbroken run's time to answer, three times a test's own clean attempt where tests share a run, and the run's own record for a verdict. */
export const EXTREME: ExtremePolicy = {
  // Not a loop body: emptying one can leave the loop running for ever.
  breaks: {
    // Not to throw: every failure under it would be the break itself.
    function: ['returnsNothing'],
    branch: ['skipped', 'alwaysTaken'],
    continuation: ['skipped'],
    handler: ['skipped'],
  },
  fine: ['negated', 'swapped', 'bumped', 'callRemoved', 'propertyRemoved'],
  unbrokenDeadline: 600_000,
  // Five times as long as with nothing broken, and never less than two seconds.
  deadline: { factor: 5, floor: 2_000 },
  // Three times the test's own clean attempt: a 1 s test may take 2 s, not 5 s. The floor absorbs a pause of the machine, such as a collection or a loaded scheduler, on an attempt of a few milliseconds, which a multiple of it would not: such a test that hangs costs a quarter of a second, not two.
  attempt: { factor: 3, floor: 250 },
  // The verdict is the run's own record, never the command's exit code: a runner can exit 0 on a failed test and non-zero on a passed one.
  verdict: ({ stopped, entered, last, asked, sources, unseen }) => {
    if (stopped === undefined) return 'unjudged';
    if (!stopped) return !entered ? 'notReached' : unseen === true ? 'unjudged' : 'survived';
    if (last?.error === undefined) return 'failed';
    // A suite that judges by a plain throw, as a property runner does, gives no assertion's name: where the throw stands tells a check from a crash.
    const at = last.frame?.slice(0, last.frame.lastIndexOf(':'));
    if (at === undefined || at === asked) return 'proven';
    // With no probed files named, a frame outside the asked test file cannot be told from the code's own.
    return sources === undefined || sources.has(at) ? 'noticed' : 'proven';
  },
  stop: ({ last }) => {
    if (last === undefined) return undefined;
    // Only a runner that tells a limit from a failure records `timedOut`, Playwright among the four; elsewhere a limit reads as the line its error names.
    if (last.ended === 'timedOut') return 'timedOut';
    return last.frame === undefined ? undefined : { at: last.frame };
  },
  leftOut: (stopped, exit) => {
    if (stopped.some((each) => each === undefined)) return 'the command leaves no record of how it ended';
    const stops = stopped.filter(Boolean).length;
    if (stops === 0) return undefined;
    if (stops === stopped.length) return `it stops with nothing broken (exit ${exit})`;
    // A test that stops in some copies alone collides with itself: a break it stops on would read as noticed.
    return `it stops in ${stops} of ${stopped.length} unbroken runs at once, so a break it stops on cannot be told from runs that collide: run the asked tests safe to run in parallel from one directory`;
  },
  // The count is of `expect` calls. Vitest and Rstest count every attempt, a failed one up to where it threw, and Jest a passed one alone, so a failed attempt's count is not read.
  predicted: (last) => (last?.ended === 'passed' && last.assertions === 0 ? 'noExpectRan' : undefined),
  // No attempt kept, or a passed one nobody counted: a failed attempt's count is not read, so none is missing.
  uncounted: (last) => last === undefined || (last.ended === 'passed' && last.assertions === undefined),
};
