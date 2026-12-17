// compass: variance-authority.reach.story
/**
 * The loops of a story whose rounds did the same again.
 *
 * A route counts a loop's rounds, and a count says nothing of what they did: a
 * loop over a thousand items stands above one that read a whole record twice.
 * So this compares the rounds of one loop with each other. A round is the
 * visits from one entry of the loop's body to the next, and what is repeated is
 * what every round made: the regions each went into, as many times as the round
 * that went into them least. Rounds are seldom alike to the visit, since the
 * item differs, so the share is counted rather than asked to be whole.
 *
 * A callback handed to a call, `map.arg0`, is read the same way: each time it
 * ran within one run of the function that wrote it is a round.
 *
 * A loop is read one run of its function at a time, and the run that repeated
 * most stands for it. The same visits are not the same input, so a loop listed
 * here is a place to read, not a defect.
 *
 * The tape has no exits. The last round ends where the function is next seen
 * outside the loop, or is entered again, or the tape ends, so it can be read
 * longer than it was; that adds to `same` only what every other round made as
 * well. A function that calls itself inside its loop starts a new run there, so
 * its rounds are read in pieces.
 */

import { readFileSync } from 'node:fs';
import { codeUnitOrder } from '@variance-authority/core/segment';
import stories from './format.cjs';
import { inCheckout, placesOf, regionsOfStory, type Region } from './read.js';

/** A loop, or a callback, whose every round made some of the same visits. */
export interface RepeatedRounds {
  /** The coordinate of the loop's body, `src/cart.ts#total/for#0/body`, or of the callback's entry. */
  readonly at: string;
  readonly file: string;
  /** The declaration the loop is in, or the callback itself; empty at a module's top level. */
  readonly name: string;
  readonly startLine?: number;
  readonly endLine?: number;
  readonly rounds: number;
  /** Visits every round made, the loop's own body among them. */
  readonly same: number;
  /** The visits beyond the first round: `same` for every round after it. */
  readonly again: number;
  /** The visits of the shortest round, and of the longest, before the last one, whose end the tape does not hold. */
  readonly fewest: number;
  readonly most: number;
}

/** The repeated rounds in the story at `path`, named through the record it was taped beside. */
export function readRepeats(root: string, path: string): RepeatedRounds[] {
  const story = stories.decodeStory(readFileSync(path));
  const { files, regions } = regionsOfStory(path, story);
  return repeatedRounds(story, files.map((file) => inCheckout(root, file)), regions);
}

/** A loop to read: the region each round opens with, the function it is in, and the regions seen only once the loop is left. */
interface Loop {
  readonly body: number;
  readonly within: number;
  readonly outside: readonly number[];
  readonly told: Pick<RepeatedRounds, 'at' | 'file' | 'name' | 'startLine' | 'endLine'>;
}

const CALLBACK = /\.arg\d+(~\d+)?$/;

/** The repeated rounds of a decoded story whose rows are `files`, the most made again first. */
export function repeatedRounds(
  story: Pick<ReturnType<typeof stories.decodeStory>, 'rows' | 'visits'>,
  files: readonly string[],
  regions: readonly (readonly Region[] | undefined)[],
): RepeatedRounds[] {
  const { visits } = story;
  const loops: Loop[] = [];
  let total = 0;
  story.rows.forEach(([, count], row) => {
    const own = regions[row];
    if (own !== undefined) loops.push(...loopsOf(files[row]!, own, total));
    total += count;
  });
  const positions = positionsOf(visits, total);
  const counted = counter(visits, total);
  const found: RepeatedRounds[] = [];
  for (const { body, within, outside, told } of loops) {
    const opened = positions(body);
    if (opened.length < 2) continue;
    const runs = positions(within);
    const left = outside.map(positions).filter((each) => each.length > 0);
    let most: Pick<RepeatedRounds, 'rounds' | 'same' | 'again' | 'fewest' | 'most'> | undefined;
    for (let first = 0; first < opened.length;) {
      const end = after(runs, opened[first]!, visits.length);
      let next = first + 1;
      while (next < opened.length && opened[next]! < end) next += 1;
      if (next - first > 1) {
        const last = opened[next - 1]!;
        const read = counted(opened.subarray(first, next), left.reduce((least, each) => Math.min(least, after(each, last, end)), end));
        // The body itself is in every round, so a round that shares nothing else repeats nothing.
        if (read.same > 1 && read.again > (most?.again ?? 0)) most = read;
      }
      first = next;
    }
    if (most !== undefined) found.push({ ...told, ...most });
  }
  return found.sort((left, right) => right.again - left.again || codeUnitOrder(left.at, right.at));
}

/** The loops and the callbacks one module holds, its regions numbered on the tape from `base`. */
function loopsOf(file: string, regions: readonly Region[], base: number): Loop[] {
  const { places, at } = placesOf(file, regions);
  const ordinals = new Map(at.map((each, ordinal) => [each, ordinal]));
  // The regions of each declaration, by the coordinate it is drawn by.
  const held = new Map<string, number[]>();
  places.forEach((place, ordinal) => {
    const own = held.get(place.at);
    if (own === undefined) held.set(place.at, [ordinal]);
    else own.push(ordinal);
  });
  const loops: Loop[] = [];
  regions.forEach((region, ordinal) => {
    const callback = region.path === 'entry' && CALLBACK.test(region.name);
    if (region.kind !== 'loop' && !callback) return;
    const coordinate = at[ordinal]!;
    const home = callback ? homeOf(file, coordinate) : places[ordinal]!.at;
    const within = ordinals.get(home) ?? ordinals.get(`${file}#module`);
    if (within === undefined) return;
    const loop = `${coordinate}/`;
    loops.push({
      body: base + ordinal,
      within: base + within,
      outside: (held.get(at[within]!) ?? [])
        .filter((each) => each !== within && each !== ordinal && (callback || !at[each]!.startsWith(loop)))
        .map((each) => base + each),
      told: {
        at: coordinate,
        file,
        name: region.name,
        ...(region.startLine === undefined ? {} : { startLine: region.startLine, endLine: region.endLine }),
      },
    });
  });
  return loops;
}

/** The coordinate of the function a callback is written in. */
function homeOf(file: string, coordinate: string): string {
  const name = coordinate.slice(file.length + 1, -'/entry'.length);
  const slash = name.lastIndexOf('/');
  return slash === -1 ? `${file}#module` : `${file}#${name.slice(0, slash)}/entry`;
}

/** Where on the tape each region was visited, in order, from one pass over it. */
function positionsOf(visits: Int32Array, total: number): (region: number) => Int32Array {
  const starts = new Int32Array(total + 1);
  for (const visit of visits) if ((visit & stories.EVALUATING) === 0) starts[visit + 1]! += 1;
  for (let region = 0; region < total; region += 1) starts[region + 1]! += starts[region]!;
  const placed = new Int32Array(starts[total]!);
  const next = starts.slice();
  visits.forEach((visit, at) => {
    if ((visit & stories.EVALUATING) === 0) placed[next[visit]!++] = at;
  });
  return (region) => placed.subarray(starts[region]!, starts[region + 1]!);
}

/** The first of `positions` past `at`, or `end` when none comes before it. */
function after(positions: Int32Array, at: number, end: number): number {
  let low = 0;
  let high = positions.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (positions[middle]! > at) high = middle;
    else low = middle + 1;
  }
  return low < positions.length && positions[low]! < end ? positions[low]! : end;
}

/** Compares rounds by the regions each went into, over counts kept for the whole reading. */
function counter(visits: Int32Array, total: number): (opened: Int32Array, end: number) => Pick<RepeatedRounds, 'rounds' | 'same' | 'again' | 'fewest' | 'most'> {
  const counts = new Int32Array(total);
  return (opened, end) => {
    // What every round so far made, by region.
    let shared = new Map<number, number>();
    let fewest = Infinity;
    let most = 0;
    for (let round = 0; round < opened.length; round += 1) {
      const until = round + 1 < opened.length ? opened[round + 1]! : end;
      const touched: number[] = [];
      let made = 0;
      for (let at = opened[round]!; at < until; at += 1) {
        const visit = visits[at]!;
        if ((visit & stories.EVALUATING) !== 0) continue;
        made += 1;
        if (counts[visit] === 0) touched.push(visit);
        counts[visit]! += 1;
      }
      if (round + 1 < opened.length) {
        fewest = Math.min(fewest, made);
        most = Math.max(most, made);
      }
      if (round === 0) shared = new Map(touched.map((region) => [region, counts[region]!]));
      else {
        for (const [region, times] of shared) {
          const now = counts[region]!;
          if (now === 0) shared.delete(region);
          else if (now < times) shared.set(region, now);
        }
      }
      for (const region of touched) counts[region] = 0;
    }
    let same = 0;
    for (const times of shared.values()) same += times;
    return { rounds: opened.length, same, again: same * (opened.length - 1), fewest, most };
  };
}
