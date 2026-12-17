// compass: variance-authority.reach.story
/**
 * The loops of a story whose rounds did the same again: what every round made,
 * the regions it went into, as many times as the round that went into them
 * least. Rounds are seldom alike to the visit, so the share is counted.
 *
 * The same visits are not the same input: a loop listed is a place to read.
 */

import { readFileSync } from 'node:fs';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { nearestOwning } from '../instrument/spliced.js';
import stories from './format.cjs';
import { coordinatesOf } from './region-coordinates.js';
import { inCheckout, regionsOfStory, type Region } from './story-regions.js';

/** A loop, or a callback, whose every round made some of the same visits. */
export interface RepeatedRounds {
  /** The coordinate of the loop's body, `src/cart.ts#total/for#0/body`, or of the callback's entry. */
  readonly at: string;
  readonly file: string;
  /** The declaration the loop is in, or the callback itself. */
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

/** A loop to read: the region each round opens with, the function it is in, and the regions whose visit says the loop was left. */
interface Loop {
  readonly body: number;
  readonly within: number;
  readonly leaves: readonly number[];
  readonly told: Pick<RepeatedRounds, 'at' | 'file' | 'name' | 'startLine' | 'endLine'>;
}

type Read = Pick<RepeatedRounds, 'rounds' | 'same' | 'again' | 'fewest' | 'most'>;

/** A function written in the call itself. One handed over by its name is a declaration like any other, and nothing on the tape says what ran it. */
const CALLBACK = /\.arg\d+$/;

/**
 * The repeated rounds of a decoded story whose rows are `files`, the most made
 * again first. A loop is read from one time it is reached to the time it is
 * left, and the time that repeated most stands for it.
 */
export function repeatedRounds(
  story: Pick<ReturnType<typeof stories.decodeStory>, 'rows' | 'visits'>,
  files: readonly string[],
  regions: readonly (readonly Region[] | undefined)[],
): RepeatedRounds[] {
  const { visits } = story;
  const total = story.rows.reduce((sum, [, count]) => sum + count, 0);
  const loops: Loop[] = [];
  // The function each region is in, by region; a row the record does not hold keeps its regions apart.
  const home = Int32Array.from({ length: total }, (_, region) => region);
  let base = 0;
  story.rows.forEach(([, count], row) => {
    const own = regions[row];
    if (own !== undefined) loops.push(...loopsOf(files[row]!, own, base, home));
    base += count;
  });
  const visited = visitsByFunction(visits, home);
  const counted = counter(visits, total);
  const role = new Uint8Array(total);
  const found: RepeatedRounds[] = [];
  for (const { body, within, leaves, told } of loops) {
    let most: Read | undefined;
    let opened: number[] = [];
    const left = (end: number) => {
      if (opened.length > 1) {
        const read = counted(opened, end);
        if (read !== undefined && read.again > (most?.again ?? 0)) most = read;
      }
      if (opened.length > 0) opened = [];
    };
    role[body] = OPENS;
    for (const region of leaves) role[region] = LEAVES;
    // A callback is kept by a function the test may never enter, and is then no round of it.
    let entered = false;
    for (const at of inOrder(visited(within), home[body] === within ? undefined : visited(body))) {
      const region = visits[at]!;
      if (role[region] === LEAVES) {
        left(at);
        entered ||= region === within;
      } else if (role[region] === OPENS && entered) opened.push(at);
    }
    // The tape has no exits: the last round ends where the loop is seen to be left, or with the tape. Read
    // too long, it adds to `same` only what every other round made as well.
    left(visits.length);
    role[body] = 0;
    for (const region of leaves) role[region] = 0;
    if (most !== undefined) found.push({ ...told, ...most });
  }
  return found.sort((one, other) => other.again - one.again || codeUnitOrder(one.at, other.at));
}

const OPENS = 1;
const LEAVES = 2;

/** The loops and the callbacks one module holds, its regions numbered on the tape from `base`; `home` takes each region's function. */
function loopsOf(file: string, regions: readonly Region[], base: number, home: Int32Array): Loop[] {
  const at = coordinatesOf(file, regions);
  const held = new Map<number, number[]>();
  const functionOf = (from: number) => nearestOwning(from, (each) => regions[each]!.path === 'entry', (each) => regions[each]!.owner);
  regions.forEach((_, ordinal) => {
    const within = functionOf(ordinal);
    home[base + ordinal] = base + within;
    const own = held.get(within);
    if (own === undefined) held.set(within, [ordinal]);
    else own.push(ordinal);
  });
  const loops: Loop[] = [];
  regions.forEach((region, ordinal) => {
    if (region.owner === undefined || (region.kind !== 'loop' && !(region.path === 'entry' && CALLBACK.test(region.name)))) return;
    const within = functionOf(region.owner);
    const around = [within];
    for (let each = region.owner; each !== within; each = regions[each]!.owner!) around.push(each);
    // Regions are numbered as they are written. One written before the loop and not around it is either in
    // the loop's own condition, seen in every round, or reached again only through a region around it.
    const inside = `${at[ordinal]!}/`;
    const after = held.get(within)!.filter((each) => each > ordinal && !at[each]!.startsWith(inside));
    loops.push({
      body: base + ordinal,
      within: base + within,
      leaves: [...around, ...after].map((each) => base + each),
      told: {
        at: at[ordinal]!,
        file,
        name: region.name,
        ...(region.startLine === undefined ? {} : { startLine: region.startLine, endLine: region.endLine }),
      },
    });
  });
  return loops;
}

/** Where on the tape each function's regions were visited, in order, from one pass over it. */
function visitsByFunction(visits: Int32Array, home: Int32Array): (region: number) => Int32Array {
  const starts = new Int32Array(home.length + 1);
  for (const visit of visits) if ((visit & stories.EVALUATING) === 0) starts[home[visit]! + 1]! += 1;
  for (let region = 0; region < home.length; region += 1) starts[region + 1]! += starts[region]!;
  const placed = new Int32Array(starts[home.length]!);
  const next = starts.slice();
  visits.forEach((visit, at) => {
    if ((visit & stories.EVALUATING) === 0) placed[next[home[visit]!]!++] = at;
  });
  return (region) => placed.subarray(starts[region]!, starts[region + 1]!);
}

/** Two ascending lists of positions as one. */
function* inOrder(one: Int32Array, other: Int32Array = new Int32Array()): Generator<number> {
  let from = 0;
  for (const at of one) {
    while (from < other.length && other[from]! < at) yield other[from++]!;
    yield at;
  }
  while (from < other.length) yield other[from++]!;
}

/**
 * Compares rounds by the regions each went into, over counts kept for the whole
 * reading. `undefined` once the rounds share nothing but the loop itself.
 */
function counter(visits: Int32Array, total: number): (opened: readonly number[], end: number) => Read | undefined {
  const counts = new Int32Array(total);
  return (opened, end) => {
    // What every round so far made, by region, and how many visits that is.
    const shared = new Map<number, number>();
    let same = 0;
    let fewest = Infinity;
    let most = 0;
    for (let round = 0; round < opened.length; round += 1) {
      const last = round + 1 === opened.length;
      const until = last ? end : opened[round + 1]!;
      const touched: number[] = [];
      let made = 0;
      let missing = same;
      // The last round is read only until it has made all the others share: its own length is not known.
      for (let at = opened[round]!; at < until && !(last && missing === 0); at += 1) {
        const visit = visits[at]!;
        if ((visit & stories.EVALUATING) !== 0) continue;
        made += 1;
        if (counts[visit] === 0) touched.push(visit);
        counts[visit]! += 1;
        if (last && counts[visit]! <= (shared.get(visit) ?? 0)) missing -= 1;
      }
      if (!last) {
        fewest = Math.min(fewest, made);
        most = Math.max(most, made);
      }
      if (round === 0) for (const region of touched) shared.set(region, counts[region]!);
      else {
        for (const [region, times] of shared) {
          const kept = Math.min(times, counts[region]!);
          // Kept at nothing, a long first round would be walked again by every short one after it.
          if (kept === 0) shared.delete(region);
          else if (kept < times) shared.set(region, kept);
        }
      }
      for (const region of touched) counts[region] = 0;
      same = 0;
      for (const times of shared.values()) same += times;
      if (same < 2) return undefined;
    }
    return { rounds: opened.length, same, again: same * (opened.length - 1), fewest, most };
  };
}
