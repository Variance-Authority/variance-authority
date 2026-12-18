// compass: variance-authority.reach.story
/**
 * The loops of a story whose rounds did the same again: what every round made,
 * the regions it went into, as many times as the round that went into them
 * least. Rounds are seldom alike to the visit, so the share is counted.
 *
 * The same visits are not the same input: a loop listed is a place to read.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { readStoryHeader, reader, type NativeRepeatedLoop } from './decode.js';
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

/**
 * The repeated rounds in the story at `path`, named through the record it was
 * taped beside, the most made again first. The addon reads them
 * (`native/src/story_walks.rs`): a loop is read from one time it is reached to
 * the time it is left, and the time that repeated most stands for it.
 */
export function readRepeats(root: string, path: string): RepeatedRounds[] {
  const loops = reader('storyRepeats')(path);
  if (loops.length === 0) return [];
  const { files, regions } = regionsOfStory(path, readStoryHeader(path));
  return toldOf(loops, files.map((file) => inCheckout(root, file)), regions);
}

/** Each loop the addon found, named by its module's regions, the most made again first. */
export function toldOf(
  loops: readonly NativeRepeatedLoop[],
  files: readonly string[],
  regions: readonly (readonly Region[] | undefined)[],
): RepeatedRounds[] {
  const coordinates = new Map<number, string[]>();
  const found = loops.map(({ row, ordinal, rounds, same, again, fewest, most }) => {
    const [file, own] = [files[row]!, regions[row]!];
    let at = coordinates.get(row);
    if (at === undefined) coordinates.set(row, at = coordinatesOf(file, own));
    const { name, startLine, endLine } = own[ordinal]!;
    return { at: at[ordinal]!, file, name, ...(startLine === undefined ? {} : { startLine, endLine }), rounds, same, again, fewest, most };
  });
  return found.sort((one, other) => other.again - one.again || codeUnitOrder(one.at, other.at));
}
