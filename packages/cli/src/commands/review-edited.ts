// compass: variance-authority/runtime/attention
/**
 * Whether the change edited the code a region that lost cases sits in. A
 * region loses cases when its own code changed, and equally when a caller in
 * another file stopped calling it, so losing cases says nothing about the edit.
 */
import type { RegionMotion } from '@variance-authority/sense/cases';
import { unheldLines } from '@variance-authority/sense/covering';
import { functionsIn } from './covering-motion-text.js';
import type { Review, ReviewFile } from './review.js';
import { functionOf, TOP_LEVEL } from './review-scope.js';

type Edited = 'edited' | 'unedited' | 'unknown';

/** How each sort is introduced: first in the sentence, and after another sort. */
const SORTS: readonly (readonly [sort: Edited, first: string, after: string])[] = [
  ['edited', ', in code the change edited', 'In code the change edited'],
  ['unedited', ', in code the change did not edit', 'In code it did not edit'],
  ['unknown', ', and whether the change edited them is not known', 'Whether it edited these is not known'],
];

/**
 * Judged by the function {@link functionOf} names, because that is the name the
 * reader is given: a branch goes with its function, and a method with its class.
 */
function editedOf(region: RegionMotion, file: ReviewFile | undefined): Edited {
  if (file === undefined || file.verdict === 'none') return 'unedited';
  if (file.ran !== true || file.regions === undefined) return 'unknown';

  const cut = file.cut ?? [];
  const name = functionOf(region);
  if (name === TOP_LEVEL) {
    // Line 0 is what a file with no written line carries, and is no line of it.
    const written = (file.written ?? []).filter(({ end }) => end > 0);
    const own = unheldLines(file.regions.filter((one) => functionOf(one) !== TOP_LEVEL), written).some((lines) => lines.length > 0);
    if (own) return 'edited';
    return cut.length > 0 ? 'unknown' : 'unedited';
  }

  if (file.regions.some((one) => functionOf(one) === name)) return 'edited';
  // Removed text stood before the line, so a region starting there did not hold it.
  if (cut.some((line) => region.startLine < line && line <= region.endLine)) return 'edited';
  // A branch or a nested function does not say where the function around it ends.
  const whole = region.kind === 'function' && region.name === name;
  return cut.length > 0 && !whole ? 'unknown' : 'unedited';
}

/** `lead`, then the functions `regions` sit in, sorted by whether the change edited them; nothing for no region. */
export function byEdit(lead: string, regions: readonly RegionMotion[], files: Review['files']): string {
  const changed = new Map(files.map((file) => [file.file, file]));
  const sorted = regions.map((region) => ({ region, sort: editedOf(region, changed.get(region.file)) }));
  const said = SORTS.flatMap(([sort, first, after]) => {
    const held = sorted.filter((one) => one.sort === sort).map(({ region }) => region);
    return held.length === 0 ? [] : [{ first, after, functions: functionsIn(held) }];
  });
  return said.map(({ first, after, functions }, at) => `${at === 0 ? `${lead}${first}` : after}: ${functions}.`).join(' ');
}
