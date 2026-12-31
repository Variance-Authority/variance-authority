// compass: variance-authority.stability.arrival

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
  const named = subjectId === undefined ? 'this subject' : `\`${subjectId}\``;
  const waited = `${Math.round(waitedMs)}ms`;

  if (waiting.length === 0) {
    const finished =
      held === null
        ? `no ${tree} was found under its root at all`
        : held === 0
          ? 'it holds no Suspense boundary at all'
          : `all ${held} of its Suspense boundaries had resolved after ${waited}`;
    return (
      `${named} is declared as a loading-state capture, and ${finished}. ` +
      'A declaration that no longer describes its subject is the same flake from ' +
      'the other side: what gets recorded now depends on how fast the machine is. ' +
      'Remove the declaration, or point it at the subject that still waits.'
    );
  }

  const shown = waiting.slice(0, 5);
  const rest = waiting.length - shown.length;
  return (
    `${named} was still waiting when it was read: ` +
    `${waiting.length} Suspense boundary(s) had not resolved after ${waited} — ${shown.map(describe).join('; ')}` +
    (rest > 0 ? `; and ${rest} more` : '') +
    '. This is a flake source: the same subject records a fallback on a slow run ' +
    'and its content on a fast one, and nobody wrote that difference. Fix what the ' +
    'Suspense boundary is waiting for, or declare this subject as a loading-state capture ' +
    'to record the fallback deliberately.'
  );
}

/** Every clause is left out when its source is, so that no sentence prints a field nobody had. */
function describe({ owners, createdBy, details = [] }: WaitingSuspense): string {
  return [
    owners.length > 0 ? `<Suspense> inside ${owners.join(' ← ')}` : '<Suspense> at the root of the subject',
    ...(createdBy === undefined ? [] : [`written by ${createdBy}`]),
    ...details,
  ].join(', ');
}
