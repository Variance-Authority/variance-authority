// compass: variance-authority.reach.story
/**
 * The sizes a test family ran at, read from its tape where its calls were
 * handed no list: the loops that walk a test's input move together from story
 * to story, so the growth most of the regions no growing region is around share
 * is the size, up to a constant.
 * A region is grown when its visits rise at one and a half powers of the size
 * or faster, every story near the fitted line. No test name and no value is
 * read: `native/src/story_sized.rs`.
 */

import { native } from '../addon.js';
import { whyAbsent } from '../test-selection/native-modules.js';
import type { NativeAmplifiedFunction } from './amplifiers.js';
import type { StoryEntry } from './read.js';
import { inCheckout } from './story-regions.js';

interface NativeSizedRegion {
  readonly function: NativeAmplifiedFunction;
  readonly path: string;
  readonly startLine?: number | null;
  readonly slope: number;
  readonly visits: readonly number[];
}

interface NativeSizedFamily {
  readonly stories: readonly number[];
  readonly sizes: readonly number[];
  readonly along: number;
  readonly without?: string | null;
  readonly grown: readonly NativeSizedRegion[];
}

export interface NativeStorySized {
  /** Each family of two stories or more among `stories`, its sizes and its grown regions: `native/src/story_sized_napi.rs`. */
  storySized?(stories: string[]): NativeSizedFamily[];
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

/** What the tape says of the families of the stories read. */
export interface Sized {
  /** Families given a size. */
  readonly sized: number;
  /** Families of two stories or more given none, by why. */
  readonly unsized: Readonly<Record<Unsized, number>>;
  /** The regions grown, steepest first. */
  readonly grown: readonly SizedRegion[];
}

/** The families of `entries`, their sizes read from their tapes, and the regions that outgrew them. */
export function readSized(root: string, entries: readonly StoryEntry[]): Sized {
  const read = native()?.storySized;
  if (read === undefined) throw new Error(`reading a family's sizes requires the Sense native addon: ${whyAbsent('storySized')}`);
  const unsized: Record<Unsized, number> = { few: 0, unshared: 0, narrow: 0, unplaced: 0 };
  const grown: SizedRegion[] = [];
  let sized = 0;
  for (const family of read(entries.map((entry) => entry.path))) {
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
  return { sized, unsized, grown };
}
