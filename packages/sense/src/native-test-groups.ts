/** What the addon answers about the tests of one file or folder, grouped by the regions they entered. */

// compass: variance-authority.reach.relations

import type { NativeJourneyBlock } from './native-journeys.js';

/** Regions told by the outermost of them: a function, or a region of a function that is not itself among them. */
export interface NativeJourneyPart {
  /** Regions in it. */
  readonly regions: number;
  /** How many places they are told by. */
  readonly places: number;
  /** The first of those places, the ones fewest tests entered first. */
  readonly named: readonly NativeJourneyBlock[];
}

/** Tests of one file that entered exactly the same regions. */
export interface NativeTestGroup {
  readonly tests: number;
  /** The first of their names, in code-unit order; a title the file repeats is numbered, `adds#1`. */
  readonly names: readonly string[];
  /** Regions each of them entered. */
  readonly regions: number;
  /** What they entered that is not in the shared part. */
  readonly beyond: NativeJourneyPart;
  /** What of the shared part they did not enter. */
  readonly without: NativeJourneyPart;
}

/** One test file of a folder. */
export interface NativeTestFileGroups {
  readonly file: string;
  readonly tests: number;
  /** Different sets of regions its tests entered. */
  readonly groups: number;
  /** Tests in the largest group. */
  readonly largest: number;
}

/** The tests of a file or a folder, grouped by the regions they entered. */
export interface NativeTestGroups {
  /** Why the recording cannot answer; every other field is empty then. */
  readonly notRecorded?: string | null;
  /** The file or folder, as the recording spells it. */
  readonly path: string;
  /** Cases the recording holds for the path: a test two projects ran is two. */
  readonly cases: number;
  /** Tests it declares. */
  readonly tests: number;
  /** Those of them that entered no recorded region, and so are in no group. */
  readonly idle: number;
  /** Whether the path is a folder: `files` answers it, and `groups` is empty. */
  readonly folder: boolean;
  /** What more than half of the file's tests entered, the idle ones aside. */
  readonly shared?: NativeJourneyPart | null;
  /** Groups in all. */
  readonly grouped: number;
  /** The first of them, most tests first. */
  readonly groups: readonly NativeTestGroup[];
  /** Test files in the folder. */
  readonly declared: number;
  /** The first of them, largest group first. */
  readonly files: readonly NativeTestFileGroups[];
}

/**
 * What the cases of one test file entered: facts a reader judges a level from,
 * never a kind of test.
 */
export interface NativeTestFileEntered {
  /** Why the recording cannot answer; every other field is empty then. */
  readonly notRecorded?: string | null;
  /** Cases the recording holds for the file. */
  readonly cases: number;
  /** Of those, the ones that entered no recorded region. */
  readonly idle: number;
  /** Modules its cases entered a region of. */
  readonly modules: number;
  /** The first of the packages those modules sit in, in code-unit order. */
  readonly packages: readonly string[];
  /** Packages past those listed. */
  readonly more: number;
  /** Modules no package holds. */
  readonly unpackaged: number;
  /** Cases that entered exactly one module. */
  readonly oneModule: number;
  /** Cases that entered modules of more than one package. */
  readonly crossing: number;
}

/** How much code each case of a recording entered, by its row. */
export interface NativeCasesReached {
  /** Modules the case entered a function or inner region of. */
  readonly modules: Uint32Array;
  /** Packages those modules sit in; a module no package holds adds none. */
  readonly packages: Uint32Array;
}

/** The calls a recording's cases were observed making from one file into another, no test file at either end. */
export interface NativeJourneysBridges {
  /** Why the prepared file cannot answer; every other field is empty then. */
  readonly notPrepared?: string | null;
  /** Cases the recording holds. */
  readonly cases: number;
  /** Files, which every number below but a count of cases points into. */
  readonly text: readonly string[];
  /** `middle, caller, reached`, repeated: `caller` called into `middle`, which went on to call into `reached`, in one case. */
  readonly through: Uint32Array;
  /** `middle, cases`, repeated: how many cases passed through it. */
  readonly throughCases: Uint32Array;
  /** `barrel, caller, reached`, repeated: `caller` called a function of `reached` that it imports through `barrel`. */
  readonly barrels: Uint32Array;
  /** `barrel, cases`, repeated: how many cases called through it. */
  readonly barrelCases: Uint32Array;
}
