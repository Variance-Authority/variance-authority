// compass: variance-authority.reach.story
/**
 * The stops of a route drawn for what was said at them: the stops something was said at, in the order it was, then
 * one stop for each other place visited, with nothing said. The cost is the notes and one pass over the visits,
 * where a full route builds a stop for every visit and folds them.
 */

import type { Place, Region, Stop } from './read.js';
import stories from './format.cjs';

/** Where a story's rows sit: each row's first visit index, its file as shown, its regions and their places. */
export interface StoryLayout {
  readonly rows: readonly (readonly [string | number, number])[];
  readonly bases: readonly number[];
  readonly shown: readonly string[];
  readonly regions: readonly (readonly Region[] | undefined)[];
  readonly declarations: readonly ({ readonly places: readonly Place[] } | undefined)[];
}

/** A note said after `visited` visits is the last of them's: its place, or the files it loaded. */
export function saidStops(
  visits: Int32Array,
  notes: readonly (readonly [number, string])[],
  opening: string[],
  { rows, bases, shown, regions, declarations }: StoryLayout,
): { readonly stops: readonly Stop[]; readonly firsts: readonly number[] } {
  const stops: Stop[] = [];
  const firsts: number[] = [];
  const placeAt = (row: number, ordinal: number): Place => {
    const file = shown[row]!;
    return regions[row] === undefined ? { file, name: '', kind: 'module', at: file } : declarations[row]!.places[ordinal]!;
  };
  let at = -1;
  let heard: string[] = [];
  for (const [visited, said] of notes) {
    if (visited === 0) {
      opening.push(said);
      continue;
    }
    const last = Math.min(visited, visits.length) - 1;
    if (last !== at) {
      at = last;
      heard = [];
      const index = visits[last]! & 0x7fffffff;
      let row = bases.length - 1;
      while (bases[row]! > index) row -= 1;
      firsts.push(last);
      stops.push(visits[last]! & stories.EVALUATING ? { loaded: [shown[row]!], said: heard } : { place: placeAt(row, index - bases[row]!), entered: 0, arms: [], said: heard });
    }
    heard.push(said);
  }
  // Then each other place it visited, once, with nothing said: a reader still sees that the case stopped there.
  const total = rows.reduce((sum, [, count]) => sum + count, 0);
  const visited = new Uint8Array(total);
  for (const entry of visits) if ((entry & stories.EVALUATING) === 0) visited[entry & 0x7fffffff] = 1;
  const spoken = new Set(stops.flatMap((stop) => ('place' in stop ? [stop.place.at] : [])));
  rows.forEach(([, count], row) => {
    for (let ordinal = 0; ordinal < count; ordinal += 1) {
      if (visited[bases[row]! + ordinal] === 0) continue;
      const place = placeAt(row, ordinal);
      if (spoken.has(place.at)) continue;
      spoken.add(place.at);
      firsts.push(visits.length - 1);
      stops.push({ place, entered: 0, arms: [] });
    }
  });
  return { stops, firsts };
}
