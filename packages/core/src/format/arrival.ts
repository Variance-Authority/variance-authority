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
const DEFAULT_ARRIVAL_TIMEOUT_MS = 5000;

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
