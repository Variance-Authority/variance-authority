// compass: variance-authority.stability.arrival

/**
 * `reason` when the subject must not be recorded, because it was found in the
 * other state than its declaration says, and `undefined` when it may be. ADR-0037.
 */
export function arrivalRefusal(pending: boolean, declaredLoading: boolean, reason: string): string | undefined {
  return pending === declaredLoading ? undefined : reason;
}

/** One look at a subject, taken while waiting for its content. */
export interface ArrivalReading {
  /** Whether something on the subject is still loading. */
  readonly pending: boolean;
  /** Whether nothing here can load, so that one reading settles it. */
  readonly final: boolean;
}

/** How long a subject is waited for, and on whose clock. Core reads no clock of its own. */
export interface ArrivalWait {
  readonly timeoutMs?: number;
  readonly pollMs?: number;
  /** Readings in a row that must find nothing loading, because content that arrives can start to load more. */
  readonly confirmations?: number;
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
}

/** How long a subject may load before it is read as it stands. */
export const DEFAULT_ARRIVAL_TIMEOUT_MS = 5000;

/** Read until nothing is loading or the time is up, and answer with the last reading. */
export async function awaitArrival<T extends ArrivalReading>(
  read: () => T,
  { timeoutMs = DEFAULT_ARRIVAL_TIMEOUT_MS, pollMs = 16, confirmations = 2, now, sleep }: ArrivalWait,
): Promise<T & { readonly waitedMs: number }> {
  const started = now();
  for (let clean = 0; ; ) {
    const reading = read();
    const waitedMs = now() - started;
    clean = reading.pending ? 0 : clean + 1;
    if (reading.final || (clean > 0 && clean >= confirmations) || waitedMs >= timeoutMs) return { ...reading, waitedMs };
    await sleep(Math.max(1, pollMs));
  }
}

/** What a wait found, in the words of the framework that was read. */
export interface ArrivalFinding {
  readonly subjectId?: string;
  /** What the framework calls a part that loads on its own, such as `Suspense boundary`. */
  readonly kind: string;
  readonly waitedMs: number;
  /** Each part still loading, described. */
  readonly loading: readonly string[];
  /** What was found when nothing was loading. */
  readonly finished: string;
}

/**
 * What was found, as the reason not to record it as the other state: finished
 * when something is loading, loading when nothing is. It rules on nothing.
 */
export function arrivalReason({ subjectId, kind, waitedMs, loading, finished }: ArrivalFinding): string {
  const named = subjectId === undefined ? 'this subject' : `\`${subjectId}\``;

  if (loading.length === 0) {
    return (
      `${named} is declared as a loading-state capture, and ${finished}. ` +
      'A declaration that no longer describes its subject is the same flake from ' +
      'the other side: what gets recorded now depends on how fast the machine is. ' +
      'Remove the declaration, or point it at the subject that still waits.'
    );
  }

  const shown = loading.slice(0, 5);
  const rest = loading.length - shown.length;
  return (
    `${named} was still waiting when it was read: ` +
    `${loading.length} ${kind}(s) had not resolved after ${Math.round(waitedMs)}ms — ${shown.join('; ')}` +
    (rest > 0 ? `; and ${rest} more` : '') +
    '. This is a flake source: the same subject records a fallback on a slow run ' +
    'and its content on a fast one, and nobody wrote that difference. Fix what the ' +
    `${kind} is waiting for, or declare this subject as a loading-state capture ` +
    'to record the fallback deliberately.'
  );
}
