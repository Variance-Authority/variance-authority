/**
 * How a case runner leaves each try's assertion count on the case's meta, as
 * source every runner's generated module declares once.
 */

/**
 * `openAssertionSlot(meta)`, as source: it opens the next try's slot in the
 * case's assertion counts under `journal` on `meta`, and returns what fills it.
 * A slot nobody fills stays `null`, which the record reads as a try nobody
 * counted, never as zero.
 *
 * @param journal The key the package's entries sit under on a case's meta.
 */
export function assertionSlotSource(journal: string): string {
  return `const openAssertionSlot = (meta) => {
  const counts = ((meta[${JSON.stringify(journal)}] ??= {}).assertions ??= []);
  const slot = counts.push(null) - 1;
  return (calls) => { counts[slot] = calls; };
};`;
}
