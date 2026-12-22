// compass: variance-authority.reach.story
/**
 * The callers that multiply work, read across stories: each story's tape walked
 * as an enter graph, who entered whom how often and with how many visits below,
 * by the addon (`native/src/story_amplifiers.rs`), and ranked there
 * (`story_amplifier_rows.rs`). A caller that calls a callee once per item,
 * where the callee walks every item, does work that grows with
 * the square of the list; across one test recorded at three sizes or more, a
 * call's cost ranks with the calls each run and the visits rise against them
 * with a log-log slope of 1.5 or more, and that is the quadratic mark; where
 * the row has no caller, the same reading is `driven` instead; within
 * one run of the caller each call costs more the
 * later it comes, and that is the growing mark. A row whose calls and costs rise
 * together only across different tests is unproven: it names the tests to run
 * at several sizes, the one way to tell an input that drives both from chance.
 *
 * Only the top rows come back from the addon, never a row per story.
 */

import { native } from '../addon.js';
import { whyAbsent } from '../test-selection/native-modules.js';
import type { StoryEntry } from './entries.js';
import { inCheckout } from './story-regions.js';

/** A function as the addon names it: the record's path, the region's name and its lines. */
export interface NativeAmplifiedFunction {
  readonly file: string;
  readonly name: string;
  readonly startLine?: number | null;
  readonly endLine?: number | null;
}

/** One of the stories a row is worst in, by its place among those asked about. */
export interface NativeAmplifiedStory {
  readonly story: number;
  readonly callsPerEntry: number;
  readonly visitsPerCall: number;
}

/** One caller to callee edge as the addon ranks it. */
export interface NativeAmplifierRow {
  readonly caller?: NativeAmplifiedFunction | null;
  readonly callee: NativeAmplifiedFunction;
  readonly through?: NativeAmplifiedFunction | null;
  readonly stories: number;
  readonly beyond: number;
  readonly callsPerEntry?: readonly number[] | null;
  readonly visitsPerCall?: readonly number[] | null;
  readonly quadratic: boolean;
  readonly driven: boolean;
  readonly growing: number;
  readonly growingIn: readonly number[];
  readonly worst: readonly NativeAmplifiedStory[];
  /** Where the row is unproven, the stories of the tests to scale, with the first line of each test's body that ran. */
  readonly scale: readonly { readonly story: number; readonly line?: number | null }[];
}

/** What the addon read across the stories asked about. */
export interface NativeAmplifiers {
  readonly partial: number;
  readonly storiesWithOmittedRuns?: number | null;
  readonly unresolved: number;
  readonly unreadable: number;
  readonly edges: number;
  readonly found: readonly NativeAmplifierRow[];
}

export interface NativeStoryAmplifiers {
  /** The `limit` edges of `stories`, a reading's path each, with the most visits beyond one call in a run of the caller: `native/src/story_amplifiers_napi.rs`. */
  storyAmplifiers?(stories: string[], limit: number): NativeAmplifiers;
}

/** A function a row names, by its path in the checkout. */
export interface Amplified {
  readonly file: string;
  readonly name: string;
  readonly startLine?: number;
  readonly endLine?: number;
}

/** A case a row names. */
export interface AmplifiedName {
  readonly file: string;
  readonly name: string;
  readonly project?: string;
}

/** A test to run at several sizes: a case of it, and the first line of its body that ran, where its story names one. */
export interface AmplifiedTest extends AmplifiedName {
  readonly line?: number;
}

/** A case a row is worst in, and what the edge did there. */
export interface AmplifiedCase extends AmplifiedName {
  readonly callsPerEntry: number;
  readonly visitsPerCall: number;
}

/** A caller whose calls into one callee multiply the work its entries do. */
export interface Amplifier {
  /** Absent where nothing the stories hold was seen to call the callee: a runner, or a file the run did not instrument. */
  readonly caller?: Amplified;
  readonly callee: Amplified;
  /**
   * A function the walk took off the stack to reach the caller, the one it took most often: where a call recorded no
   * return, one made as that function's last act reads the same as one the caller made after it returned, and the call
   * may have come through it. Absent where no call along the edge passed one.
   */
  readonly through?: Amplified;
  /** How many stories crossed the edge. */
  readonly stories: number;
  /** The callee's visits beyond one call in each run of the caller that called it, summed over those stories: the rank. */
  readonly beyond: number;
  /** The range of calls across stories, preferring repeated runs and then the most visits. Absent without a clean run. */
  readonly callsPerEntry?: readonly [number, number];
  /** The fewest and the most visits per call across the same runs. Absent without a clean run. */
  readonly visitsPerCall?: readonly [number, number];
  /** Whether, across at least three sizes of one test, each size makes more of both: the work grows with the square of what the calls are made for. Never on a row with no caller, which is `driven` instead. */
  readonly quadratic: boolean;
  /**
   * The same reading where the row has no caller, so the record cannot say who chose how many calls to make. The test's
   * own loop did, and the work is quadratic if the application calls it as often on one input; a test that builds a new
   * input for each call reads the same. Or a library the run did not instrument did, for the application.
   */
  readonly driven: boolean;
  /** How many whole stories found each call along the edge, in call order, costing more than the calls before it: call `i` walking `i` items, read within one run of the caller. */
  readonly growing: number;
  /** The first three of those cases, most calls first. */
  readonly growingIn: readonly AmplifiedName[];
  /** The cases with the most visits per run of the caller, most first: where to look. */
  readonly worst: readonly AmplifiedCase[];
  /**
   * Where calls each run and visits each call rise together across different tests, but no one test runs the edge at
   * three sizes: the tests whose stories made the most calls along it, one or two, to run at three sizes or more and
   * read again, one story of each test family. Empty for a marked row and for one a test already runs at three sizes.
   */
  readonly scale: readonly AmplifiedTest[];
}

/** The amplifiers the stories hold, and what of them could not be read. */
export interface Amplifiers {
  readonly found: readonly Amplifier[];
  /** Every edge with work beyond one call in a run of the caller; `found` holds the first of them. */
  readonly edges: number;
  readonly stories: number;
  /** Stories whose tape lost some of what the case ran, or holds another case's work run in the middle of it: they mark nothing. */
  readonly partial: number;
  /** Stories whose saved evidence omitted a caller run with a missing return. Their complete runs are still read. */
  readonly storiesWithOmittedRuns?: number;
  /** Files a story ran at a text the record beside it holds no regions for, whose visits are not read. */
  readonly unresolved: number;
  readonly unreadable: number;
}

/** The case a reading is of. */
function namedCase(entry: StoryEntry): AmplifiedName {
  return { file: entry.file, name: entry.name, ...(entry.project === undefined ? {} : { project: entry.project }) };
}

/** The `limit` amplifiers of `entries`, one reading of a case each, their files named from the checkout at `root`. */
export function readAmplifiers(root: string, entries: readonly StoryEntry[], limit: number): Amplifiers {
  const read = native()?.storyAmplifiers;
  if (read === undefined) throw new Error(`reading the callers that multiply work requires the Sense native addon: ${whyAbsent('storyAmplifiers')}`);
  const answer = read(entries.map((entry) => entry.path), limit);
  const named = (one: NativeAmplifiedFunction): Amplified => ({
    file: inCheckout(root, one.file),
    name: one.name,
    ...(one.startLine == null ? {} : { startLine: one.startLine }),
    ...(one.endLine == null ? {} : { endLine: one.endLine }),
  });
  return {
    found: answer.found.map((row) => ({
      ...(row.caller == null ? {} : { caller: named(row.caller) }),
      callee: named(row.callee),
      ...(row.through == null ? {} : { through: named(row.through) }),
      stories: row.stories,
      beyond: row.beyond,
      ...(row.callsPerEntry == null ? {} : { callsPerEntry: [row.callsPerEntry[0]!, row.callsPerEntry[1]!] as const }),
      ...(row.visitsPerCall == null ? {} : { visitsPerCall: [row.visitsPerCall[0]!, row.visitsPerCall[1]!] as const }),
      quadratic: row.quadratic,
      driven: row.driven,
      growing: row.growing,
      growingIn: row.growingIn.map((story) => namedCase(entries[story]!)),
      worst: row.worst.map(({ story, callsPerEntry, visitsPerCall }) => {
        return { ...namedCase(entries[story]!), callsPerEntry, visitsPerCall };
      }),
      scale: row.scale.map(({ story, line }) => ({ ...namedCase(entries[story]!), ...(line == null ? {} : { line }) })),
    })),
    edges: answer.edges,
    stories: entries.length,
    partial: answer.partial,
    ...(answer.storiesWithOmittedRuns == null ? {} : { storiesWithOmittedRuns: answer.storiesWithOmittedRuns }),
    unresolved: answer.unresolved,
    unreadable: answer.unreadable,
  };
}
