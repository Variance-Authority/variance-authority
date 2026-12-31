// compass: variance-authority.stability.arrival

/**
 * `reason` when the subject must not be recorded, because it was found in the
 * other state than its declaration says, and `undefined` when it may be. ADR-0037.
 */
export function arrivalRefusal(pending: boolean, declaredLoading: boolean, reason: string): string | undefined {
  return pending === declaredLoading ? undefined : reason;
}
