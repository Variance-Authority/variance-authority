import { arrivalReason, arrivalRefusal, awaitArrival, type ArrivalReading } from '@variance-authority/core/format';
import { boundariesUnder, type SuspenseBoundary } from './suspense.js';

/**
 * Waiting for a subject to arrive, and ruling on one that did not.
 *
 * `suspense.ts` reads the boundaries; this file is what a run *does* with the
 * reading, and the two are separate for a reason that outlived the line count.
 * The reading works anywhere a fiber does. The decision needs to know something
 * no fiber says — whether an operator declared this subject's fallback to be
 * the subject. `suspenseRefusal` is told it by a direct caller. A page agent
 * takes one look and its wording from here, through `reactAdapter`, and
 * `frameworks` in `@variance-authority/dom` waits and is told it. Both ask
 * `arrivalRefusal` in `@variance-authority/core` for the verdict.
 *
 * The policy itself is ADR-0037: a subject still waiting is **refused, not
 * captured**.
 */

export type SuspenseOutcome =
  /** Read, and nothing was waiting. The subject had arrived. */
  | 'settled'
  /** Read, and something was still waiting when the wait ran out. */
  | 'pending'
  /**
   * Nobody looked. No fiber at or under the node, so this is not a React
   * subject — or it is one this package could not find, which is the same
   * evidence. Never to be reported as `settled`: a page with no React and a page
   * that finished arriving are different facts, and a run that conflates them
   * declares every non-React subject to have waited successfully.
   */
  | 'unobserved';

export interface SuspenseSettlement {
  readonly outcome: SuspenseOutcome;
  /** How long `awaitSuspense` actually waited, in milliseconds. */
  readonly waitedMs: number;
  /** Boundaries found in the subtree at the last read, in any state. */
  readonly boundaries: number;
  /** Those still waiting when it gave up. Empty unless `outcome` is `pending`. */
  readonly pending: readonly SuspenseBoundary[];
}

export interface SuspenseWaitOptions {
  /**
   * Give up after this long. Defaults to 5000.
   *
   * `0` is a legitimate value and means *read once, wait for nothing* — which is
   * what a subject deliberately captured mid-arrival wants, and what an operator
   * who has decided this project should not wait on React at all asks for.
   */
  readonly timeoutMs?: number;
  /** How often to re-read. Defaults to 16, one frame. */
  readonly pollMs?: number;
  /**
   * Consecutive clean reads required before a subtree counts as settled.
   * Defaults to 2.
   *
   * The waterfall guard. A boundary resolving does not merely flip a field: it
   * commits children, and those children may suspend on a boundary that did not
   * exist a moment ago. Returning on the first clean read would photograph the
   * gap between the first spinner leaving and the second arriving — a capture
   * that is *neither* state, taken exactly once in a hundred runs, which is the
   * hardest kind of flake to attribute.
   */
  readonly confirmations?: number;
}

/**
 * Wait until nothing under `node` is suspended, and say what was if it never is.
 *
 * The other tools in this category cannot ask this question, so they answer a
 * different one: take a screenshot, take another, compare, repeat. That poll is
 * in pixel space, so a fallback and its content that happen to occupy the same
 * box read as settled, and when it gives up it can name nothing — the output is
 * a timeout against a subject, not a boundary against a component.
 *
 * React holds the answer as a value on a fiber. So *is this page still arriving*
 * stops being a heuristic over images and becomes a read, and the failure gets a
 * subject: **this `<Suspense>`, written by this component, never resolved.**
 *
 * Returns rather than throws, for the reason `awaitQuiet` and `network.settle()`
 * do: what to do about a page that never finishes is the caller's decision, and
 * it needs the reading to make it. The caller that turns this into a red build
 * is `suspenseRefusal`.
 */
export async function awaitSuspense(
  node: Node,
  options: SuspenseWaitOptions = {},
): Promise<SuspenseSettlement> {
  const { waitedMs, ...look } = await awaitArrival(() => lookForSuspense(node), { ...options, now, sleep });
  return settlementOf(look, waitedMs);
}

/** The boundaries under a node, as one look finds them. */
export interface SuspenseLook extends ArrivalReading {
  /** `null` when no fiber was found to read. */
  readonly found: readonly SuspenseBoundary[] | null;
}

/** One look, for a caller that does the waiting: `awaitSuspense`, or `frameworks` for a whole page. */
export function lookForSuspense(node: Node): SuspenseLook {
  const found = boundariesUnder(node);
  // A subtree holding no boundary at all has no waterfall to guard against
  // and is the overwhelmingly common case, so it pays nothing. Only a page
  // that actually uses Suspense pays for the confirmation read.
  return { found, pending: found?.some(isWaiting) ?? false, final: found === null || found.length === 0 };
}

/** What a look amounts to once the wait it ended is over. */
export function settlementOf({ found, pending }: SuspenseLook, waitedMs: number): SuspenseSettlement {
  return {
    outcome: found === null ? 'unobserved' : pending ? 'pending' : 'settled',
    waitedMs,
    boundaries: found?.length ?? 0,
    pending: found?.filter(isWaiting) ?? [],
  };
}

function isWaiting(boundary: SuspenseBoundary): boolean {
  return boundary.state !== 'resolved';
}

export interface LoadingDeclaration {
  /**
   * The operator declared this subject a capture of its *loading* state.
   *
   * The one escape hatch, and it is a declaration rather than a threshold: a
   * skeleton is a legitimate thing to hold a baseline over, and a suite that
   * could not express it would be pushing people towards suppressing the check
   * entirely.
   */
  readonly declaredLoading?: boolean;
  /** Named in the sentence, so a refusal identifies itself in a run's output. */
  readonly subjectId?: string;
}

/**
 * Why this subject must not be recorded, or `undefined` when it may be.
 *
 * The forced decision, and the shape is deliberate: `string | undefined`, like
 * `unresizable`, so a collector's use of it is one `if` and cannot silently
 * become a warning nobody reads.
 *
 * A subject that was still waiting is **refused, not captured**. Every other
 * outcome is worse in a way that costs somebody a day:
 *
 * - *Capture it anyway.* The baseline is now a spinner, approved by somebody who
 *   did not notice, and the first run on a faster machine reports the component
 *   arriving as a regression.
 * - *Capture it and warn.* Identical, plus a line in a log. The baseline is
 *   still wrong and the build is still green.
 * - *Wait longer.* A boundary that never resolves is not slow. The timeout is
 *   already the thing that distinguishes those two.
 *
 * Refusal is also symmetric, which is what keeps the escape hatch honest: a
 * subject declared to capture a loading state, that then settles, is refused
 * too. A declaration nobody deleted is a subject whose baseline flips between a
 * skeleton and a component depending on the weather — the same flake the
 * declaration was written to prevent, arriving from the other side.
 */
export function suspenseRefusal(
  settlement: SuspenseSettlement,
  declaration: LoadingDeclaration = {},
): string | undefined {
  return arrivalRefusal(
    settlement.outcome === 'pending',
    declaration.declaredLoading === true,
    arrivalSentence(settlement, declaration.subjectId),
  );
}

/**
 * What was found, as the reason not to record it as the other state: finished
 * when something is pending, loading when nothing is. It rules on nothing.
 */
export function arrivalSentence(settlement: SuspenseSettlement, subjectId?: string): string {
  return arrivalReason({
    ...(subjectId === undefined ? {} : { subjectId }),
    kind: 'Suspense boundary',
    waitedMs: settlement.waitedMs,
    loading: settlement.pending.map(describeBoundary),
    finished:
      settlement.outcome === 'unobserved'
        ? 'no React tree was found under its root at all'
        : settlement.boundaries === 0
          ? 'it holds no Suspense boundary at all'
          : `all ${settlement.boundaries} of its Suspense boundaries had resolved ` +
            `after ${Math.round(settlement.waitedMs)}ms`,
  });
}

/**
 * One boundary, as much of it as React knew.
 *
 * Every clause is conditional because every source of it is: `createdBy` is
 * development-only, a key exists only if somebody wrote one, and a boundary at
 * the top of the subject has no owners. A sentence that printed `written by
 * undefined` would be this project reporting a field it does not have.
 */
function describeBoundary(boundary: SuspenseBoundary): string {
  const parts: string[] = [
    boundary.owners.length > 0
      ? `<Suspense> inside ${boundary.owners.join(' ← ')}`
      : '<Suspense> at the root of the subject',
  ];

  if (boundary.createdBy !== undefined) parts.push(`written by ${boundary.createdBy}`);
  if (boundary.key !== undefined) parts.push(`key ${boundary.key}`);
  if (boundary.depth > 0) parts.push(`nested ${boundary.depth} deep`);
  // A different problem with a different fix, and folding it into the same
  // sentence would send somebody to look for a request that was never made.
  if (boundary.state === 'dehydrated') parts.push('awaiting hydration, not data');

  return parts.join(', ');
}

function now(): number {
  const clock = globalThis.performance;
  return clock && typeof clock.now === 'function' ? clock.now() : Date.now();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
