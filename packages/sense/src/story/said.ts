// compass: variance-authority.reach.story
/**
 * The stops of a route drawn for what was said at them: the stops something was said at, in the order it was, then
 * one stop for each other place visited, with nothing said. The cost is the notes and one pass over the visits,
 * where a full route builds a stop for every visit and folds them.
 */

import type { Place, Stop } from './read.js';
import stories from './format.cjs';

/**
 * The stops of `visits` for what `notes` said, a note said at no visit going to `opening`. `rowOf` places a visit's
 * index in its row, `fileOf` names a row's file, and `visit` takes it as the full drawing does, answering its place, or nothing while a file loads.
 */
export function saidStops(
  visits: Int32Array,
  notes: readonly (readonly [number, string])[],
  opening: string[],
  total: number,
  rowOf: (index: number) => number,
  visit: (index: number, row: number, evaluating: boolean) => Place | undefined,
  fileOf: (row: number) => string,
): { readonly stops: readonly Stop[]; readonly firsts: readonly number[] } {
  // Each index visited once, with whether a call stood on it or a file loaded through it.
  const CALLED = 1;
  const LOADED = 2;
  const kinds = new Uint8Array(total);
  for (const entry of visits) kinds[entry & 0x7fffffff]! |= entry & stories.EVALUATING ? LOADED : CALLED;
  const places = new Map<number, Place>();
  for (let index = 0; index < total; index += 1) {
    if (kinds[index] === 0) continue;
    const row = rowOf(index);
    if (kinds[index]! & LOADED) visit(index, row, true);
    const place = kinds[index]! & CALLED ? visit(index, row, false) : undefined;
    if (place !== undefined) places.set(index, place);
  }
  const stops: Stop[] = [];
  const firsts: number[] = [];
  let at = -1;
  let heard: string[] = [];
  for (const [visited, said] of notes) {
    if (visited === 0 || visits.length === 0) {
      opening.push(said);
      continue;
    }
    const last = Math.min(visited, visits.length) - 1;
    if (last !== at) {
      at = last;
      heard = [];
      const entry = visits[last]!;
      const index = entry & 0x7fffffff;
      firsts.push(last);
      stops.push(entry & stories.EVALUATING ? { loaded: [fileOf(rowOf(index))], said: heard } : { place: places.get(index)!, entered: 0, arms: [], said: heard });
    }
    heard.push(said);
  }
  // Then each other place it visited, once, with nothing said: a reader still sees that the case stopped there.
  const spoken = new Set(stops.flatMap((stop) => ('place' in stop ? [stop.place.at] : [])));
  for (const place of places.values()) {
    if (spoken.has(place.at)) continue;
    spoken.add(place.at);
    firsts.push(visits.length - 1);
    stops.push({ place, entered: 0, arms: [] });
  }
  return { stops, firsts };
}
