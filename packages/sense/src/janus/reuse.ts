// compass: variance-authority.reach
/**
 * What the verdicts an earlier ask kept leave this ask to run, decided from
 * what `keptVerdicts` read and nothing else: which tests each break still
 * needs, whether the kept unbroken runs stand, what a break answers from the
 * kept verdicts, and which of a run's verdicts are worth keeping.
 */

import type { WalkMode } from '../instrument/spliced.js';
import type { TestRead } from './extreme.js';
import type { Stop, Verdict } from './extreme-policy.js';
import type { RepeatedVerdict } from './repeated.js';

/** A verdict a break's run gave, with how the test stopped under it. */
export interface KeptVerdict {
  readonly verdict: Verdict;
  readonly stop?: Stop;
}

/** What an earlier ask kept for this one: the tests whose reads still hold, with why each was left out when it was, and their verdicts. */
export interface Kept {
  readonly deadline?: number;
  readonly canary?: string;
  /** Whether the last run that repeats cases found the runner without the seam, so it tries no fine break. */
  readonly seamless?: boolean;
  /** Whether the last ask ran one run at a time, its runs at once colliding: an ask that keeps its unbroken run runs as narrow. */
  readonly alone?: boolean;
  readonly holding: ReadonlyMap<string, { readonly left?: string; readonly cases: number }>;
  /** The test's kept verdict on the break `key` names, while its reads hold. */
  verdict(key: string, test: string): KeptVerdict | undefined;
}

/** What one ask learnt, for `keepVerdicts`: each test's reads in its unbroken run, undefined where the run's record did not say, and each verdict a run gave. */
export interface Learnt {
  readonly deadline: number;
  readonly canary?: string;
  readonly seamless?: boolean;
  readonly alone?: boolean;
  readonly tests: ReadonlyMap<string, { readonly reads: TestRead | undefined; readonly left?: string; readonly cases: number }>;
  /** The exact breaks asked of each test, including those without a judgment. */
  readonly asked?: readonly { readonly key: string; readonly test: string; readonly mode: WalkMode }[];
  readonly verdicts: readonly { readonly key: string; readonly test: string; readonly verdict: Verdict; readonly stop?: Stop }[];
}

/** How an unbroken run left the asked tests: what a break may take, why each test, in the order asked, was left out of every verdict when it was, and what it read, for `keepVerdicts`. */
export interface Unbroken {
  readonly deadline: number;
  readonly left: readonly (string | undefined)[];
  /** How many cases the run held by each test's name, as `RunEnd.cases` counts them: a broken run that holds fewer does not say how the rest ended. */
  readonly cases: ReadonlyMap<string, number>;
  readonly learnt: Learnt['tests'];
}

/** What the kept verdicts leave an ask to run. */
export interface Reuse {
  /** The unbroken run an earlier ask kept, when it still answers: every test's reads hold and one of them was judged. Absent, the unbroken runs run again. */
  readonly unbroken?: Unbroken;
  /** Each break's tests no kept verdict answers: one whose reads changed, one left out before when the unbroken runs run again, and a judged one with no verdict on it. */
  readonly needed: readonly ReadonlySet<string>[];
  /** The breaks, by index, some test still needs: these run. */
  readonly run: readonly number[];
  /** The breaks, by index, the kept verdicts answer whole: these run nothing. */
  readonly fromKept: readonly number[];
}

/** The verdict `kept` holds on `test` under the break `key` that answers it: an `unjudged` one, which an older release kept, answers nothing. */
function answering(kept: Kept, key: string, test: string): ReturnType<Kept['verdict']> {
  const held = kept.verdict(key, test);
  return held?.verdict === 'unjudged' ? undefined : held;
}

/** What `kept` leaves to run of the asked `tests`, and of each break by its key and the tests that entered its region. */
export function reuseOf(kept: Kept, tests: readonly string[], breaks: readonly { readonly key: string; readonly tests: readonly string[] }[]): Reuse {
  const held = tests.map((each) => kept.holding.get(each));
  const whole = kept.deadline !== undefined && held.every((each) => each !== undefined) && held.some((each) => each!.left === undefined);
  const needed = breaks.map(({ key, tests: entered }) => new Set(entered.filter((each) => {
    const test = kept.holding.get(each);
    return test === undefined || (test.left === undefined ? answering(kept, key, each) === undefined : !whole);
  })));
  const ids = needed.map((_, id) => id);
  return {
    ...(whole ? { unbroken: { deadline: kept.deadline!, left: held.map((each) => each!.left), cases: new Map(tests.map((each, at) => [each, held[at]!.cases])), learnt: new Map() } } : {}),
    needed,
    run: ids.filter((id) => needed[id]!.size > 0),
    fromKept: ids.filter((id) => needed[id]!.size === 0),
  };
}

/** The kept verdicts that answer a break for the tests a run judges and no run of this ask has to, with how each stopped. */
export function keptAnswer(kept: Kept, key: string, tests: Iterable<string>, needed: ReadonlySet<string>, judged: ReadonlySet<string>): [Map<string, RepeatedVerdict>, Map<string, Stop>] {
  const verdicts = new Map<string, RepeatedVerdict>();
  const stops = new Map<string, Stop>();
  for (const each of tests) {
    const held = needed.has(each) || !judged.has(each) ? undefined : answering(kept, key, each);
    if (held !== undefined) verdicts.set(each, held.verdict);
    if (held?.stop !== undefined) stops.set(each, held.stop);
  }
  return [verdicts, stops];
}

/**
 * The verdicts a break's run gave that are worth keeping: those of the tests it was run for, save `hung`, which hangs
 * on how long the run took and no read keys, and `unjudged`, which no run judged, so the next ask runs it again and a
 * verdict kept by an older release is not read as this one's.
 */
export function learnable(key: string, needed: ReadonlySet<string>, verdicts: ReadonlyMap<string, RepeatedVerdict>, stops: ReadonlyMap<string, Stop>): Learnt['verdicts'] {
  return [...verdicts].flatMap(([test, verdict]) => {
    if (!needed.has(test) || verdict === 'hung' || verdict === 'unjudged') return [];
    const stop = stops.get(test);
    return [{ key, test, verdict: verdict as Verdict, ...(stop === undefined ? {} : { stop }) }];
  });
}
