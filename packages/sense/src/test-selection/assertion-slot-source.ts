/**
 * How a case runner leaves each try's assertion count on the case's meta, as
 * source every runner's generated module declares once.
 */

import { META_KEY } from './meta-key.js';

/**
 * `openAssertionSlot(meta)`, as source: it opens the next try's slot in the
 * case's assertion counts under {@link META_KEY} on `meta`, and returns what
 * fills it.
 * A slot nobody fills stays `null`, which the record reads as a try nobody
 * counted, never as zero.
 */
export function assertionSlotSource(): string {
  return `const openAssertionSlot = (meta) => {
  const counts = ((meta[${JSON.stringify(META_KEY)}] ??= {}).assertions ??= []);
  const slot = counts.push(null) - 1;
  return (calls) => { counts[slot] = calls; };
};`;
}
