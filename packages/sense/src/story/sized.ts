// compass: variance-authority.reach.story
/**
 * The sizes a test family ran at, read from its tape where its calls were
 * handed no list: the loops that walk a test's input move together from story
 * to story, so the growth most of the regions no growing region is around share
 * is the size, up to a constant.
 * A region is grown when its visits make the square against the size, as
 * `--amplifiers` judges a family's stories. No test name and no value is
 * read: `native/src/story_sized.rs`.
 * A round is hidden cost when its time rises with the rounds while its visits
 * stay flat, read from the clock a story keeps: `native/src/story_hidden.rs`.
 */

import { native } from '../addon.js';
import { whyAbsent } from '../test-selection/native-modules.js';
import type { NativeAmplifiedFunction } from './amplifiers.js';
import type { StoryEntry } from './entries.js';
import { inCheckout } from './story-regions.js';

interface NativeSizedRegion {
  readonly function: NativeAmplifiedFunction;
  readonly path: string;
  readonly startLine?: number | null;
  readonly slope: number;
  readonly visits: readonly number[];
}

interface NativeHiddenRegion {
  readonly function: NativeAmplifiedFunction;
  readonly path: string;
  readonly startLine?: number | null;
  readonly slope: number;
  readonly stories: readonly number[];
  readonly rounds: readonly number[];
  readonly time: readonly number[];
}

interface NativeSizedFamily {
  readonly stories: readonly number[];
  readonly sizes: readonly number[];
  readonly along: number;
  readonly without?: string | null;
  readonly asked: boolean;
  readonly grown: readonly NativeSizedRegion[];
  readonly hidden: readonly NativeHiddenRegion[];
}

export interface NativeStorySized {
  /** Each family of two stories or more among `stories`, its sizes and its grown regions: `native/src/story_sized_napi.rs`. */
  storySized?(stories: string[], sizing: boolean[], process: string[], place: number[]): NativeSizedFamily[];
}

/** Why a family has no size: fewer than three stories, no growth more regions share than another, or sizes within four times of each other. */
export type Unsized = 'few' | 'unshared' | 'narrow' | 'unplaced';

/** A region whose visits rose faster than its family's size, by its function and its path in it. */
export interface SizedRegion {
  readonly file: string;
  readonly name: string;
  readonly path: string;
  readonly startLine?: number;
  /** The log-log slope of its visits against the size: 2 is quadratic. */
  readonly slope: number;
  /** Its visits and the size, story by story, smallest size first. */
  readonly runs: readonly { readonly test: string; readonly size: number; readonly visits: number }[];
}

/**
 * A round of a loop, or a call that each round makes, whose time grew with the rounds while its visits did not: the
 * cost is where no probe is, a builtin or code the recording left out.
 */
export interface HiddenRegion {
  readonly file: string;
  readonly name: string;
  readonly path: string;
  readonly startLine?: number;
  /** The log-log slope of a round's time against the rounds: 1 where the loop's whole time makes the square. */
  readonly slope: number;
  /** Its rounds and the milliseconds a round, story by story, fewest rounds first. */
  readonly runs: readonly { readonly test: string; readonly rounds: number; readonly ms: number }[];
}

/** What the tape says of the families of the stories read. */
export interface Sized {
  /** Families given a size. */
  readonly sized: number;
  /** Families of two stories or more given none, by why. */
  readonly unsized: Readonly<Record<Unsized, number>>;
  /** The regions grown, steepest first. */
  readonly grown: readonly SizedRegion[];
  /** The rounds whose time grew where their visits did not, steepest first; read in every family, sized or not. */
  readonly hidden: readonly HiddenRegion[];
}

/**
 * The families of `entries`, their sizes read from the tapes of those `sizing` says,
 * the regions that outgrew them, and the rounds of every entry whose time grew.
 */
export function readSized(root: string, entries: readonly StoryEntry[], sizing: readonly boolean[]): Sized {
  const read = native()?.storySized;
  if (read === undefined) throw new Error(`reading a family's sizes requires the Sense native addon: ${whyAbsent('storySized')}`);
  const unsized: Record<Unsized, number> = { few: 0, unshared: 0, narrow: 0, unplaced: 0 };
  const grown: SizedRegion[] = [];
  const hidden: HiddenRegion[] = [];
  let sized = 0;
  for (const family of read(entries.map((entry) => entry.path), [...sizing], entries.map((entry) => entry.process ?? ''), entries.map((entry) => entry.place ?? 0))) {
    for (const round of family.hidden) {
      hidden.push({
        file: inCheckout(root, round.function.file),
        name: round.function.name,
        path: round.path,
        ...(round.startLine == null ? {} : { startLine: round.startLine }),
        slope: round.slope,
        runs: round.rounds
          .map((rounds, at) => ({ test: entries[round.stories[at]!]!.name, rounds, ms: round.time[at]! }))
          .sort((one, other) => one.rounds - other.rounds),
      });
    }
    if (!family.asked) continue;
    if (family.without != null) {
      unsized[family.without as Unsized] += 1;
      continue;
    }
    sized += 1;
    const order = family.sizes.map((size, at) => ({ size, at })).sort((one, other) => one.size - other.size);
    for (const region of family.grown) {
      grown.push({
        file: inCheckout(root, region.function.file),
        name: region.function.name,
        path: region.path,
        ...(region.startLine == null ? {} : { startLine: region.startLine }),
        slope: region.slope,
        runs: order.map(({ size, at }) => ({ test: entries[family.stories[at]!]!.name, size, visits: region.visits[at]! })),
      });
    }
  }
  grown.sort((one, other) => other.slope - one.slope);
  hidden.sort((one, other) => other.slope - one.slope);
  return { sized, unsized, grown, hidden };
}
