// compass: variance-authority.reach
/**
 * A run whose sources are not the checkout's, which asks what the tests answer
 * and not whether they type-check. ts-jest checks a test file against the
 * sources the run serves, and fails the whole file, before a case runs, where a
 * served source changed an inferred type.
 */

import type { TransformerEntry } from './jest-transformer.js';

/** Set to `1` in the environment of such a run. */
export const UNCHECKED_VARIABLE = 'VARIANCE_AUTHORITY_UNCHECKED';

/** ts-jest by its name, or by the path a preset resolves it to. */
const TS_JEST = /(?:^|[\\/])ts-jest(?:[\\/]|$)/u;

/** `entry`, with ts-jest's type check off in such a run. */
export function uncheckedIn(entry: TransformerEntry): TransformerEntry {
  const [name, options] = typeof entry === 'string' ? [entry, {}] : entry;
  return process.env[UNCHECKED_VARIABLE] === '1' && TS_JEST.test(name) ? [name, { ...options, diagnostics: false }] : entry;
}
