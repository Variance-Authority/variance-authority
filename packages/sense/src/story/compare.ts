// compass: variance-authority.reach.story
/**
 * Sets of readings compared: what some sides do every time and the rest never do.
 *
 * Async work finishes in another order on every run, so a difference between
 * two readings is no answer by itself. It becomes one when it holds on every
 * reading of some sides and on none of the rest: where they went, what was
 * said, and in what order. What differs within a side is counted as unsteady
 * and left out, and with one reading on a side nothing is told apart from noise.
 *
 * The addon walks every visit of every reading (`native/src/story_compare.rs`,
 * which says how): a reading holds up to millions of them, and only the
 * comparison crosses.
 */

import { reader } from './decode.js';
import type { Place, StoryEntry } from './entries.js';

/** The readings one side of a comparison is made of, and what to call it. */
export interface Side {
  readonly name: string;
  readonly readings: readonly StoryEntry[];
}

/** A region some sides went into every time and the rest never did. */
export interface PlaceDifference {
  readonly place: Place;
  /** Where in the declaration: `entry` for the declaration itself, `if#0/else` for an arm. */
  readonly path: string;
  /** The region's coordinate, `src/price.js#lineTotal/if#0/else`; absent where the record does not hold the module's regions. */
  readonly at?: string;
  readonly startLine?: number;
  readonly endLine?: number;
  /**
   * For an arm of an `if`, the line the `if` is named by: where its `then`
   * starts. An `if` written with no `else` is given one on the line it ends,
   * so the `else`'s own start names a different line from its `then`'s.
   */
  readonly constructLine?: number;
}

/** Something a comparison orders: a declaration's first arrival, a module loading, or a line said. */
export type Moment =
  | { readonly place: Place }
  | { readonly loaded: string }
  | { readonly said: string };

/**
 * What the sides named hold on every reading and the other sides on none, each
 * first in the order the newest reading of the first of those sides reached it.
 */
export interface Only {
  /** The sides that hold it, in the order the comparison was given them. */
  readonly sides: readonly string[];
  /** Regions they went into. */
  readonly places: readonly PlaceDifference[];
  /** Lines they said. */
  readonly said: readonly string[];
}

/**
 * Two moments every reading reaches, in an order each side holds on every
 * reading: `before` reaches `pair[0]` first, `after` reaches it second.
 */
export interface Order {
  readonly pair: readonly [Moment, Moment];
  /** The sides that reach `pair[0]` first; the first side is always one of them. */
  readonly before: readonly string[];
  readonly after: readonly string[];
}

/**
 * Sides of readings set against each other: what some sides did on every
 * reading and the rest on none, the orders the sides hold differently, and a
 * count of what moves within a side as well.
 */
export interface Comparison {
  /** The case the first side's newest reading is of. */
  readonly file: string;
  readonly name: string;
  readonly sides: readonly SideSummary[];
  /** What separates the sides, one entry for each set of sides that holds something, in the order of the sides. */
  readonly only: readonly Only[];
  /** Orders the sides hold differently, first in the order the first side's newest reading reached the earlier of the two. */
  readonly orders: readonly Order[];
  /** What differs between readings of one side as well: counted, never listed. */
  readonly unsteady: { readonly places: number; readonly said: number; readonly order: number };
  /** Files left out of the comparison, in code-unit order: each ran at a text whose regions the record cannot name, beside another text. */
  readonly leftOut: readonly string[];
  /** Readings missing part of their run: visits or lines past what the tape keeps, or a page gone before it was read. */
  readonly incomplete: number;
  /** Whether a side holds one reading, so no difference can be told from a run that just went another way. */
  readonly single: boolean;
}

export interface SideSummary {
  readonly name: string;
  readonly readings: number;
  /** How many of them threw or rejected. */
  readonly stopped: number;
}

/** Compare two sides or more, in the order given; the first side's case names the comparison. */
export function compareReadings(root: string, sides: readonly Side[]): Comparison {
  const asked = sides.map((side) => ({ name: side.name, paths: side.readings.map((entry) => entry.path) }));
  return JSON.parse(reader('storyCompare')(root, asked)) as Comparison;
}

/** What lines said mean in another run, as a comparison reads them: a handed object's ref without its number, and no instance or render. */
export function acrossRuns(said: readonly string[]): string[] {
  return reader('storySaidAcrossRuns')([...said]);
}
