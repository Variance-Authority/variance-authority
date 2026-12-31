// compass: variance-authority.stability.arrival
import { arrivalReason } from './arrival.js';

/** One `<Suspense>` still waiting, as much of it as its framework knew. */
export interface WaitingSuspense {
  /** The components around it, innermost first. */
  readonly owners: readonly string[];
  /** The component that wrote it. */
  readonly createdBy?: string;
  /** What only this framework can say of it, such as the key it was given. */
  readonly details?: readonly string[];
}

/** What a wait for every `<Suspense>` a subject holds found. */
export interface SuspenseFinding {
  readonly subjectId?: string;
  readonly waitedMs: number;
  readonly waiting: readonly WaitingSuspense[];
  /** How many it holds in any state, or `null` when the framework does not render the subject. */
  readonly held: number | null;
  /** What was looked for under the subject, such as `React tree`. */
  readonly tree: string;
}

/**
 * What was found, as the reason not to record it as the other state: finished
 * when a boundary is waiting, loading when none is. It rules on nothing.
 */
export function suspenseReason({ subjectId, waitedMs, waiting, held, tree }: SuspenseFinding): string {
  return arrivalReason({
    ...(subjectId === undefined ? {} : { subjectId }),
    kind: 'Suspense boundary',
    waitedMs,
    loading: waiting.map(describe),
    finished:
      held === null
        ? `no ${tree} was found under its root at all`
        : held === 0
          ? 'it holds no Suspense boundary at all'
          : `all ${held} of its Suspense boundaries had resolved after ${Math.round(waitedMs)}ms`,
  });
}

/** Every clause is left out when its source is, so that no sentence prints a field nobody had. */
function describe({ owners, createdBy, details = [] }: WaitingSuspense): string {
  return [
    owners.length > 0 ? `<Suspense> inside ${owners.join(' ← ')}` : '<Suspense> at the root of the subject',
    ...(createdBy === undefined ? [] : [`written by ${createdBy}`]),
    ...details,
  ].join(', ');
}
