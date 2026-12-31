// compass: variance-authority/runtime/attention
/**
 * Whether the change edited the code a region that lost cases sits in. A
 * region loses cases when its own code changed, and equally when a caller in
 * another file stopped calling it, so losing cases says nothing about the edit.
 */
import type { RegionMotion } from '@variance-authority/sense/cases';
import { functionsIn } from './covering-motion-text.js';
import type { Review } from './review.js';

/** How each sort is introduced: first in the sentence, and after another sort. */
const SORTS: readonly (readonly [edited: boolean | undefined, first: string, after: string])[] = [
  [true, ', in code the change edited', 'In code the change edited'],
  [false, ', in code the change did not edit', 'In code it did not edit'],
  [undefined, ', and whether the change edited them is not known', 'Whether it edited these is not known'],
];

/** A `review.json` kept before regions said it, which `--from-run` reads, holds no `edited`. */
type Region = Omit<RegionMotion, 'edited'> & { readonly edited?: boolean };

/** `lead`, then the functions `regions` sit in, sorted by whether the change edited them; nothing for no region. */
export function byEdit(lead: string, regions: readonly Region[], files: Review['files']): string {
  // The diff counts an edited comment as an edited line; the review has compared the code of these files and found none changed.
  const same = new Set(files.filter((file) => file.verdict === 'none').map((file) => file.file));
  const editedOf = (region: Region): boolean | undefined => (same.has(region.file) ? false : region.edited);
  const said = SORTS.flatMap(([edited, first, after]) => {
    const held = regions.filter((region) => editedOf(region) === edited);
    return held.length === 0 ? [] : [{ first, after, functions: functionsIn(held, true) }];
  });
  return said.map(({ first, after, functions }, at) => `${at === 0 ? `${lead}${first}` : after}: ${functions}.`).join(' ');
}
