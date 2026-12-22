// compass: variance-authority.reach
/**
 * A run whose sources are not the checkout's, which asks what the tests answer
 * and not whether they type-check. An integration whose transformer checks
 * types turns that check off in it: a served source that changed an inferred
 * type would fail the whole file before a case runs. The served source is out
 * of the check by a pragma of its own; this covers the test files that import it.
 */

/** Set to `1` in the environment of such a run. */
export const UNCHECKED_VARIABLE = 'VARIANCE_AUTHORITY_UNCHECKED';
