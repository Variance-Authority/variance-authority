/**
 * Where a region is, as one string a person can read and a reader can key by.
 *
 * A region is the file it is in, the declaration it belongs to and the
 * structure inside that declaration: `src/price.js#lineTotal/if#0/else`. The
 * top level has no name, so its own region is `src/price.js#module`. Two
 * declarations of one name — two functions called `total`, say — are told
 * apart by their order in the module: the second is `total~2`, and every
 * region and declaration inside it carries that, `…#total~2/if#0/then`,
 * whatever the first one holds.
 *
 * Nothing in it depends on lines or on the text's digest, so a region keeps its
 * coordinate across an edit that leaves its declaration and structure alone,
 * and two recordings of one file name the same region the same way.
 */

import { reader } from './decode.js';

/**
 * Each region's coordinate, in the order `regions` holds them. A region belongs
 * to the last `entry` of its name at or before it. Each segment of a name is
 * numbered among its namesakes under the same numbered parent, so a function
 * nested in the second `handle` is `handle~2/inner`. The addon's `coordinates_of`
 * (`native/src/story_places.rs`) answers it, as for every story reading.
 */
export function coordinatesOf(
  file: string,
  regions: readonly { readonly name: string; readonly path: string }[],
): string[] {
  return reader('storyRegionCoordinates')(file, regions.map(({ name }) => name), regions.map(({ path }) => path));
}

/**
 * The ordinal of the region that draws each region of one module: a
 * function's `entry`, or the `module` region for the top level — the last of
 * its name at or before it, so two declarations of one name stay two. A region
 * of a name whose own region comes after it, or that the module does not hold,
 * is drawn by the first region it has. A drawer never comes after what it draws: the addon's `drawers_of`.
 */
export function drawersOf(regions: readonly { readonly name: string; readonly path: string }[]): number[] {
  return reader('storyRegionDrawers')(regions.map(({ name }) => name), regions.map(({ path }) => path));
}
