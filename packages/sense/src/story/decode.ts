// compass: variance-authority.reach.story
/**
 * A story read back. The addon is the one reader (`native/src/story_file.rs`):
 * the magic (`VASTRY\0\1` for visits alone, `VASTRY\0\2` with returns),
 * a `u32` length and that much JSON padded to 4, then an `i32` a
 * visit, those before the case first, then an `f64` a visit where the header
 * says `stamped`, then two `i32` a return, as many pairs as `returns` says; a test's story says `ticks` instead, the clock every few
 * hundred visits, which the addon reads and this module leaves out. A visit is an index in the story's own row table, as the
 * realm's are the order its modules registered in, with the evaluating bit as
 * its sign bit. `format.cts` writes it.
 */

import { native } from '../addon.js';
import type { ModuleId } from '../instrument/index.js';
import { whyAbsent } from '../test-selection/native-modules.js';

/** A story read back. */
export interface Story {
  /** The test file, as the runner named it. */
  readonly file: string;
  /** The case, as the runner named it: `describe > case`. */
  readonly name: string;
  /** `[module, block count]` for every module a visit names, in first-visit order. */
  readonly rows: readonly (readonly [ModuleId, number])[];
  /**
   * What ran outside any case just before this one began: the last case's
   * `afterEach` and this one's `beforeEach`, whichever the runner ran outside
   * the case's bracket. A reader never labels them as the case.
   */
  readonly before: Int32Array;
  /** What ran in the case, in order. */
  readonly visits: Int32Array;
  /**
   * Visits made after the tape stopped, in this case or another since the tape
   * last started. Zero is a tape that kept everything.
   */
  readonly untaped: number;
  /**
   * How many times another case's work ran in the middle of this one's. Only
   * a run that follows cases through the async context can see it; elsewhere it
   * is zero because one case runs at a time.
   */
  readonly interleaved: number;
  /** Whether the case's body threw or rejected; absent where the collector could not see it settle. */
  readonly stopped?: boolean;
  /** What was said during the case: how many of its visits came before each line, and the line. */
  readonly notes: readonly (readonly [at: number, text: string])[];
  /** What was said before the case began, the same way over `before`. */
  readonly beforeNotes: readonly (readonly [at: number, text: string])[];
  /** Lines the tape did not keep. */
  readonly unnoted: number;
  /** The most visits at each length handed to a function, by region. */
  readonly arrayGrowth?: readonly {
    readonly entry: number;
    readonly name: string;
    readonly length: number;
    readonly regions: readonly (readonly [ordinal: number, visits: number])[];
  }[];
  /** The completeness of the recorded array observations, where present. */
  readonly growthPartial?: boolean;
  /** Each test line a statement of the case ran at, placed as {@link notes} are; `1` marks a hook's. */
  readonly lines: readonly TestLine[];
  /** Each test line run before the case began, placed as {@link beforeNotes} are. */
  readonly beforeLines: readonly TestLine[];
  /** The project the case ran under, where its runner runs one file in several: `chromium`, `firefox`. */
  readonly project?: string;
  /**
   * Whether a page the case ran in was gone before what it ran there was read,
   * so the story is missing it; absent where the writer could not tell.
   */
  readonly lost?: boolean;
  /**
   * Where the case's story moves from one realm to another, for a case that
   * ran in pages: each part placed as {@link lines} are, with the frame it ran
   * in, numbered from 1 in the order the case met them, and the document in
   * it, numbered across the case. Frame and document 0 is the runner's own
   * process. Absent where the case ran in one realm.
   */
  readonly parts?: readonly Part[];
  /** When each of {@link visits} was made, in milliseconds since the epoch; only a live head stamps them. */
  readonly stamps?: Float64Array;
  /** When the execution settled, as its stamps say; absent where the head could not see it settle: a page, a turn a trace alone names, a scope open as the head closed. */
  readonly end?: number;
  /**
   * How many of {@link visits} came before each time the process ran other
   * work in the middle of this execution's, ascending. Work that ran after the
   * last visit is in it, which {@link interleaved} does not count.
   */
  readonly crossed?: readonly number[];
}

/** Where a case's story moves into another realm: after `at` visits and `said` notes, frame `frame`'s document `document`. */
export type Part = readonly [at: number, said: number, frame: number, document: number];

/**
 * Where a test line's statement ran, the line, how many of its part's notes
 * were said before it — a line and a note at one visit keep the order they came
 * in — and `1` where it is a hook's. A line is where the case was, not
 * something it said, so it is never a note.
 */
export type TestLine = readonly [at: number, line: number, said: number, hook?: 1];

/** What one story says the functions it stopped at were handed, every note keyed `file\0name\0startLine`. */
export interface StoryHanded {
  readonly partial: boolean;
  readonly pages: boolean;
  readonly unordered: string[];
  readonly handed: { readonly key: string; readonly notes: string[] }[];
}

/** One module's regions by ordinal, in columns: `-1` where a region has no owner or no line. */
export interface NativeModuleRegions {
  readonly kind: Uint8Array;
  readonly name: readonly string[];
  readonly path: readonly string[];
  readonly owner: Int32Array;
  readonly startLine: Int32Array;
  readonly endLine: Int32Array;
}

/** The calls of a story handed a list: the open each began at, its entry, and the regions it went into with their visits, ending at `ends`. */
export interface NativeGrowthCalls {
  readonly open: Uint32Array;
  readonly entryRow: Uint32Array;
  readonly entry: Uint32Array;
  readonly ends: Uint32Array;
  readonly row: Uint32Array;
  readonly ordinal: Uint32Array;
  readonly visits: Uint32Array;
}

/** The story reader: `native/src/story_read_napi.rs`. */
export interface NativeStoryReader {
  decodeStory?(bytes: Uint8Array): { readonly header: string; readonly before: Int32Array; readonly visits: Int32Array; readonly stamps?: Float64Array | null };
  storyHeader?(path: string): { readonly header: string; readonly visits: number; readonly lostSome: boolean };
  /** The answers of one owner each, asked one at a time: `native/src/story_owners_napi.rs`. */
  storySteady?(sides: string[][][]): { readonly held: { readonly sides: number[]; readonly keys: string[] }[]; readonly unsteady: string[] };
  storyRegionCoordinates?(file: string, names: string[], paths: string[]): string[];
  storyRegionDrawers?(names: string[], paths: string[]): number[];
  storyUnrendered?(notes: string[]): string[];
  storyRegions?(directory: string, ids: string[], counts: Uint32Array): (NativeModuleRegions | null)[];
  storyGrowth?(path: string, opens: Uint32Array): NativeGrowthCalls;
  /** The comparison of readings: `native/src/story_compare_napi.rs`. */
  storyCompare?(root: string, sides: { name: string; paths: string[] }[]): string;
  storySaidAcrossRuns?(said: string[]): string[];
  storyHanded?(path: string, root: string, said: boolean): StoryHanded;
  storyToldModules?(stories: Uint8Array[]): string[];
  storyTold?(heads: { stories: Uint8Array[]; modules: ToldModule[] }[], untold: boolean[], complete: boolean, limit: number): { readonly span?: string | null; readonly heads: string[][] };
  storyAnswer?(asked: StoryAsked): { readonly text?: string | null; readonly refused?: string | null };
}

/** What one story says the functions it stopped at were handed, every note keyed `file\0name\0startLine`. */

/** One module's regions by ordinal, as a host cut them: `-1` where a region has no line. */
export interface ToldModule {
  readonly id: string;
  readonly kind: string[];
  readonly name: string[];
  readonly path: string[];
  readonly startLine: number[];
  readonly endLine: number[];
}

/** One story to answer for, and how much of it to read: at most one of the zooms is set. */
export interface StoryAsked {
  readonly path: string;
  readonly root: string;
  readonly json: boolean;
  /** Which reading of the case this is, and how many are kept. */
  readonly reading?: { readonly of: number; readonly label?: string; readonly written?: number; readonly unmatched?: string };
  readonly whole?: boolean;
  /** `--in`, a file as the checkout names it. */
  readonly inFile?: string;
  readonly package?: string;
  readonly around?: number;
  readonly page?: string;
  readonly repeats?: boolean;
}

/** The addon's `name`, or an error saying why there is none. */
export function reader<Name extends keyof NativeStoryReader>(name: Name): NonNullable<NativeStoryReader[Name]> {
  const found = native()?.[name];
  if (found === undefined) throw new Error(`reading a story requires the Sense native addon: ${whyAbsent(name)}`);
  return found as NonNullable<NativeStoryReader[Name]>;
}

/** A story's bytes read back, or an error naming what they are not. */
export function decodeStory(bytes: Uint8Array): Story {
  const { header, before, visits, stamps } = reader('decodeStory')(bytes);
  return { ...toldIn(header), before, visits, ...(stamps == null ? {} : { stamps }) };
}

/** What a story's header says, its lists defaulted where the writer left them out. */
function toldIn(header: string): Omit<Story, 'before' | 'visits' | 'stamps'> {
  const told = JSON.parse(header) as Omit<Story, 'before' | 'visits' | 'stamps' | 'notes' | 'beforeNotes' | 'unnoted' | 'lines' | 'beforeLines'> &
    Partial<Pick<Story, 'notes' | 'beforeNotes' | 'unnoted' | 'lines' | 'beforeLines'>> & { before?: unknown; stamped?: unknown; returns?: unknown };
  const { before: _before, stamped: _stamped, returns: _returns, ...rest } = told;
  return {
    ...rest,
    notes: told.notes ?? [],
    beforeNotes: told.beforeNotes ?? [],
    unnoted: told.unnoted ?? 0,
    lines: told.lines ?? [],
    beforeLines: told.beforeLines ?? [],
  };
}

/**
 * The story at `path` as its header tells it, its visits left on disk: a reader
 * whose walk the addon runs needs the rows and notes, never the tape. `lostSome`
 * is whether it lost some of what ran, as the addon judges every story.
 */
export function readStoryHeader(path: string): Omit<Story, 'before' | 'visits' | 'stamps'> & { readonly lostSome: boolean } {
  const { header, lostSome } = reader('storyHeader')(path);
  return { ...toldIn(header), lostSome };
}

/**
 * The file, the case and how many visits the case made, read from a story's
 * header and its size without reading the visits. Listing a directory of
 * stories must not cost the sum of them: one hot loop writes tens of megabytes.
 */
export function storyHeader(file: string): {
  readonly file: string;
  readonly name: string;
  readonly project?: string;
  readonly visits: number;
  readonly stopped?: boolean;
  readonly lost?: boolean;
} {
  const { header, visits } = reader('storyHeader')(file);
  const told = toldIn(header);
  return {
    file: told.file,
    name: told.name,
    ...(told.project === undefined ? {} : { project: told.project }),
    visits,
    ...(told.stopped === undefined ? {} : { stopped: told.stopped }),
    ...(told.lost === undefined ? {} : { lost: told.lost }),
  };
}
