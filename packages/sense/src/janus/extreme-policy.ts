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
  /** Whether the test failed, as its runner said, or stopped, where the record keeps only how its body ended; undefined when the record does not say. */
  readonly stopped: boolean | undefined;
  /** Whether the test's body was cut short, whatever its runner made of that: a test expected to fail passes with it. Undefined when the record does not say. */
  readonly threw?: boolean | undefined;
  /** How many cases that run had of the test's name, where one the record gives no attempt, though it kept them, counts as two: it may stand for two projects' copies, and nothing says when it is one. */
  readonly cases?: number;
  /** Whether the end is about the text this run was served, as {@link overOwnText} reads the run's record. An end that is not says nothing of the break. */
  readonly over: boolean;
  /** The test's last attempt in that run, as the runner reported it; absent when the record kept none. */
  readonly last?: Pick<RecordedAttempt, 'ended' | 'message' | 'frame' | 'error'>;
  /** The asked test file, from the checkout's root, as a frame names it. */
  readonly asked?: string;
  /** Whether the run saw the function entered but not the broken site reached, as a fine break's run of its own does: a pass there says nothing of the break. */
  readonly unseen?: boolean;
  /** Whether the break was a fine one, inside a region, rather than of the whole region, where a test that stops may have checked nothing but that the code ran. Only a fine break can be proven. */
  readonly fine?: boolean;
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
 * What the test did under a break that ran and was judged. A stop under a fine
 * break is `noticed` when its error has a name the language itself throws, a
 * line that could not run on what the break gave. Any other is read from where
 * it was thrown, since a check may throw an error of any name: `proven` when on
 * the test's side — the asked test file, a helper the record does not probe, or
 * a library alone, with no frame in the checkout — `noticed` when in a file the
 * record probes, and `failed` when its runner names no error. Every stop
 * under the break of a whole region is `failed`: the test needs the region to
 * run, and nothing says it checks what the region works out.
 */
export type Verdict = 'proven' | 'noticed' | 'failed' | 'survived' | 'notReached' | 'unjudged';

/** Whether a verdict says a test noticed the break: it was `proven`, `noticed` or `failed`. */
export function noticedBy(verdict: string): boolean {
  return verdict === 'proven' || verdict === 'noticed' || verdict === 'failed';
}

/** Whose text of the broken files a run's record says a test ran over. */
export interface Served {
  /** The record holds the broken file by the run's own text. */
  readonly own: boolean;
  /** It holds a broken file by another text, as one a page loaded from another run's server. */
  readonly other: boolean;
  /** The test itself entered the broken region in the run's own text. */
  readonly entered: boolean;
  /** The region ran there, by any test of the file or as it loaded. */
  readonly ran: boolean;
}

/**
 * Whether a test's end is about its own run's text: it is where the test
 * entered the broken region there. A test may also stop on a region a hook or
 * a load ran for it. The record does not say who that was for, and another
 * run's server may have stopped the test, so that counts only from a run
 * `alone`: nothing but its break changed since the test passed. A pass without
 * the region never counts: a server up before the ask may have answered.
 */
export function overOwnText({ own, other, entered, ran }: Served, stopped: boolean | undefined, alone: boolean): boolean {
  return own && !other && (entered || (alone && stopped === true && ran));
}

/** Whether a run's end says nothing of its break: the record does not hold how the test ended, or the end is not about the text the run was served. */
export function saysNothing({ stopped, over }: Pick<RunEnd, 'stopped' | 'over'>): boolean {
  return stopped === undefined || !over;
}

export interface ExtremePolicy {
  /** The kinds of region a break is made in, each with the breaks made in it, in the order they run. */
  readonly breaks: Readonly<Record<string, readonly RegionOperator[]>>;
  /** The fine breaks made in a function's own code, beside its region's. */
  readonly fine: readonly FineOperator[];
  /** Milliseconds a run no earlier run timed may take before it is stopped: the run with nothing broken, and the canary, the first on text the checkout does not hold. */
  readonly unbrokenDeadline: number;
  /** How long a break run of its own may take, scaled from the slower of the whole run with nothing broken and the canary's, a run on new text that paid its cold start. */
  readonly deadline: { readonly factor: number; readonly floor: number };
  /** How long one test's attempt under a break may take in a run many tests share, scaled from that test's own clean attempt. */
  readonly attempt: { readonly factor: number; readonly floor: number };
  /** What a break's run end says of the break. */
  readonly verdict: (end: RunEnd) => Verdict;
  /** How the test stopped, for a run end whose verdict is `proven`, `noticed` or `failed`; undefined when its record does not say. */
  readonly stop: (end: RunEnd) => Stop | undefined;
  /**
   * Why a test's breaks cannot be judged, given how it ended in each run
   * with nothing broken, run at once as wide as the breaks, and how each of
   * those runs exited; undefined when they can be.
   */
  readonly leftOut: (ends: readonly (Pick<RunEnd, 'stopped' | 'threw'> & { readonly exit: number })[], exit: number) => string | undefined;
  /** Whether one run with nothing broken and nothing beside it may say more than those runs did, given how each asked test ended in each of them. */
  readonly asksAlone: (tests: readonly (readonly (Pick<RunEnd, 'stopped' | 'threw'> & { readonly exit: number })[])[]) => boolean;
}

/** The names taken for a line that could not run on the values it got: a read of `undefined`, a text that does not parse. */
const ENGINE_ERRORS: ReadonlySet<string> = new Set(['TypeError', 'SyntaxError', 'ReferenceError', 'RangeError']);

/** The policy `variance proves` asks with: the four kinds of region whose break skips code, each broken every way its kind allows, every fine break of a function's own code, five times the slower of the unbroken run and the canary's to answer a break in a run of its own, three times a test's own clean attempt where tests share a run, and the run's own record for a verdict. */
export const EXTREME: ExtremePolicy = {
  // Not a loop body: emptying one can leave the loop running for ever.
  breaks: {
    // Not to throw: every failure under it would be the break itself.
    function: ['returnsNothing'],
    branch: ['skipped', 'alwaysTaken'],
    continuation: ['skipped'],
    handler: ['skipped'],
  },
  fine: ['negated', 'swapped', 'bumped', 'callRemoved', 'propertyRemoved', 'entryRemoved'],
  unbrokenDeadline: 600_000,
  // Five times as long as the slower of the run with nothing broken and the canary's, and never less than two seconds.
  deadline: { factor: 5, floor: 2_000 },
  // Three times the test's own clean attempt: a 1 s test may take 2 s, not 5 s. The floor absorbs a pause of the machine, such as a collection or a loaded scheduler, on an attempt of a few milliseconds, which a multiple of it would not: such a test that hangs costs a quarter of a second, not two.
  attempt: { factor: 3, floor: 250 },
  // The verdict is the run's own record, never the command's exit code: a runner can exit 0 on a failed test and non-zero on a passed one.
  verdict: ({ stopped, over, last, asked, sources, unseen, fine }) => {
    if (saysNothing({ stopped, over })) return 'unjudged';
    if (!stopped) return unseen === true ? 'unjudged' : 'survived';
    if (fine !== true || last?.error === undefined) return 'failed';
    // A matcher that refuses its input with a `TypeError` reads so too: the name cannot tell the two apart.
    if (ENGINE_ERRORS.has(last.error)) return 'noticed';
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
  leftOut: (ends, exit) => {
    const stopped = stoppedIn(ends);
    if (stopped.some((each) => each === undefined)) return 'the command leaves no record of how it ended';
    const stops = stopped.filter(Boolean).length;
    if (stops === 0) return undefined;
    if (stops === stopped.length) return `it stops with nothing broken (exit ${exit})`;
    // A test that stops in some copies alone collides with itself: a break it stops on would read as noticed.
    return `it stops in ${stops} of ${stopped.length} unbroken runs at once, so a break it stops on cannot be told from runs that collide: run the asked tests safe to run in parallel from one directory`;
  },
  asksAlone: (tests) => {
    const clean = tests.map((ends) => stoppedIn(ends).filter((each) => each === false).length);
    // The runs collided where a test ended clean in some alone. A copy that left no record counts against one that ended clean: a server that could not take the port a copy beside it holds ends before any test does.
    if (clean.some((count, at) => count > 0 && count < tests[at]!.length)) return true;
    // The run that repeats cases starts beside these, so a place it holds stops every test in every copy, a lone copy too, and no two copies differ to show it.
    return clean.every((count) => count === 0);
  },
};

/** Whether a test stopped in each run with nothing broken, undefined where its record does not say. The one place an exit code is read: a body that ended in a run that exited 0 is a pass, also where the report cannot say which test of a name it was. */
function stoppedIn(ends: readonly (Pick<RunEnd, 'stopped' | 'threw'> & { readonly exit: number })[]): (boolean | undefined)[] {
  return ends.map((end) => end.stopped ?? (end.threw === false && end.exit === 0 ? false : undefined));
}
