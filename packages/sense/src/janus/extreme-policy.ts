// compass: variance-authority.reach
/**
 * What `protectionOf` is told rather than decides: which regions are broken
 * and how, how long a run may take, and what a run's end says of the break. The
 * mechanism runs the breaks; this is the policy it takes as a parameter.
 */

import type { RecordedAttempt } from '../test-selection/attempts-record.js';
import type { BreakOperator } from './break-text.js';

/** What a function broken to throw throws: a message a reader of the run's output, and of its record, can tell from the code's own. */
const BROKEN = 'variance proves: broken';

/** What a run's own record says of the asked test after a break. */
export interface RunEnd {
  /** Whether the test stopped, undefined when the record does not say. */
  readonly stopped: boolean | undefined;
  /** Whether the test entered the broken region in that run. */
  readonly entered: boolean;
  /** The test's last attempt in that run, as the runner reported it; absent when the record kept none. */
  readonly last?: Pick<RecordedAttempt, 'ended' | 'message' | 'frame'>;
}

/**
 * How a test that noticed a break stopped: on the error the break throws, at
 * the runner's limit where the runner records one as its own, or at the nearest line of the checkout that failed,
 * which is the test's assertion or the code that crashed on what the break
 * gave.
 */
export type Stop = 'onBreak' | 'timedOut' | { readonly at: string };

/**
 * What the record answers for a region with no break run: no `expect` ran on the recorded pass of any test that
 * entered it, so a break is noticed only by a crash, or by an `expect` that pass did not reach.
 */
export type Prediction = 'unnoticedByAssertion';

/** What the test did under a break that ran and was judged. */
export type Verdict = 'noticed' | 'survived' | 'notReached' | 'unjudged';

export interface ExtremePolicy {
  /** The kinds of region a break is made in, each with the breaks made in it, in the order they run. */
  readonly breaks: Readonly<Record<string, readonly BreakOperator[]>>;
  /** The message a function broken to throw throws. */
  readonly thrown: string;
  /** Milliseconds the run with nothing broken may take before it is stopped. */
  readonly unbrokenDeadline: number;
  /** Milliseconds a break may take, given how long the run with nothing broken took. */
  readonly deadlineAfter: (unbrokenMilliseconds: number) => number;
  /** What a break's run end says of the break. */
  readonly verdict: (end: RunEnd) => Verdict;
  /** How the test stopped, for a run end whose verdict is `noticed`; undefined when its record does not say. */
  readonly stop: (end: RunEnd) => Stop | undefined;
  /**
   * Why a test's breaks cannot be judged, given whether it stopped in each run
   * with nothing broken, run at once as wide as the breaks; undefined when they
   * can be.
   */
  readonly leftOut: (stopped: readonly (boolean | undefined)[], exit: number) => string | undefined;
  /**
   * What a test's last recorded attempt answers for a region it entered, with
   * no break of it run; undefined when the attempt answers nothing. A region
   * is predicted only when every entering test gives the same defined answer.
   */
  readonly predicted: (last: Pick<RecordedAttempt, 'ended' | 'assertions'> | undefined) => Prediction | undefined;
  /** Whether the record kept too little of a test's last attempt for `predicted` to read, so the answer counts it apart. */
  readonly uncounted: (last: Pick<RecordedAttempt, 'ended' | 'assertions'> | undefined) => boolean;
}

/** A break may run this many times as long as the run with nothing broken, and never less than {@link DEADLINE_FLOOR} milliseconds. */
const DEADLINE_FACTOR = 5;
const DEADLINE_FLOOR = 2_000;

/** The policy `variance proves` asks with: the four kinds of region whose break ends the test or skips code, each broken every way its kind allows, five times the unbroken run's time to answer, and the run's own record for a verdict. */
export const EXTREME: ExtremePolicy = {
  // Not a loop body: emptying one can leave the loop running for ever.
  breaks: {
    function: ['returnsNothing', 'throws'],
    branch: ['skipped', 'alwaysTaken'],
    continuation: ['skipped'],
    handler: ['skipped'],
  },
  thrown: BROKEN,
  unbrokenDeadline: 600_000,
  deadlineAfter: (unbroken) => Math.max(DEADLINE_FLOOR, Math.ceil(unbroken * DEADLINE_FACTOR)),
  // The verdict is the run's own record, never the command's exit code: a runner can exit 0 on a failed test and non-zero on a passed one.
  verdict: ({ stopped, entered }) => (stopped === undefined ? 'unjudged' : stopped ? 'noticed' : entered ? 'survived' : 'notReached'),
  stop: ({ last }) => {
    if (last === undefined) return undefined;
    // Only a runner that tells a limit from a failure records `timedOut`, Playwright among the four; elsewhere a limit reads as the line its error names.
    if (last.ended === 'timedOut') return 'timedOut';
    // The break's own error is told by its message: its frame is the broken region's, which also holds lines a test can fail at.
    if (last.message?.includes(BROKEN) === true) return 'onBreak';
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
  predicted: (last) => (last?.ended === 'passed' && last.assertions === 0 ? 'unnoticedByAssertion' : undefined),
  // No attempt kept, or a passed one nobody counted: a failed attempt's count is not read, so none is missing.
  uncounted: (last) => last === undefined || (last.ended === 'passed' && last.assertions === undefined),
};
