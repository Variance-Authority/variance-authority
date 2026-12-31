// compass: variance-authority/runtime/attention
/**
 * Whether the change edited the code a region that lost cases sits in. A
 * region loses cases when its own code changed, and equally when a caller in
 * another file stopped calling it, so losing cases says nothing about the edit.
 */
import type { RegionMotion } from '@variance-authority/sense/cases';
import type { CoveringMotion } from './covering-motion.js';
import { functionsIn } from './covering-motion-text.js';

/** How each sort is introduced: first in the sentence, and after another sort. */
const SORTS: readonly (readonly [edited: boolean | undefined, first: string, after: string])[] = [
  [true, ', in code the change edited', 'In code the change edited'],
  [false, ', in code the change did not edit', 'In code it did not edit'],
  [undefined, ', and whether the change edited them is not known', 'Whether it edited these is not known'],
];

/** A `review.json` kept before regions said it, which `--from-run` reads, holds no `edited`. */
type Region = Omit<RegionMotion, 'edited'> & { readonly edited?: boolean };

/** `lead`, then the functions `regions` sit in, sorted by whether the change edited them; nothing for no region. */
export function byEdit(lead: string, regions: readonly Region[]): string {
  const said = SORTS.flatMap(([edited, first, after]) => {
    const held = regions.filter((region) => region.edited === edited);
    return held.length === 0 ? [] : [{ first, after, functions: functionsIn(held) }];
  });
  return said.map(({ first, after, functions }, at) => `${at === 0 ? `${lead}${first}` : after}: ${functions}.`).join(' ');
}

/** `motion` with no region edited in a file whose code the review compared and found the same: the diff counts an edited comment as an edited line. */
export function codeEdits(motion: CoveringMotion, readings: ReadonlyMap<string, { readonly verdict?: string | undefined }>): CoveringMotion {
  if (motion.moved === undefined) return motion;
  const regions = motion.moved.regions.map((region) => (readings.get(region.file)?.verdict === 'none' ? { ...region, edited: false } : region));
  return { ...motion, moved: { ...motion.moved, regions } };
}
