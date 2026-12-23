/**
 * What the native scanner's journey calls take and answer: the graph a
 * selection walks, a change, and the counts and names a fold or stitch reports.
 */

import type { Hunk } from './test-selection/placed.js';

export interface NativeJourneyGraph {
  readonly names: readonly string[];
  readonly kinds: Uint8Array;
  readonly dependsOffset: Uint32Array;
  readonly dependsTarget: Uint32Array;
  readonly dependsKind: Uint8Array;
  readonly dependentsOffset: Uint32Array;
  readonly dependentsTarget: Uint32Array;
  readonly dependentsKind: Uint8Array;
  /** The `EDGE_KINDS` indices a runtime walk follows. */
  readonly through: readonly number[];
  readonly shadows: readonly { readonly file: string; readonly shadows: readonly string[] }[];
}

export interface NativeJourneySelection {
  readonly whole: readonly string[];
  readonly entered: readonly string[];
  readonly unread: readonly string[];
  /** Absent from an addon built before a suite could decline relations. */
  readonly declined?: readonly string[];
}

export interface NativeJourneyChange {
  readonly file: string;
  /** Flat inclusive `[start, end]` pairs; empty names the whole file. */
  readonly ranges: number[];
  /** What reading the file's two texts proved, `none` or `bodies`; absent when none was made. */
  readonly read?: string;
}

/** One side of `motionModules`: a record, the part of it holding the cases, and the cases compared. */
export interface NativeMotionSide {
  readonly file: string;
  /** `before`, the layer the last run retired; absent for the record's case index. */
  readonly section?: 'before';
  /** Only these case ids are compared; absent compares every case. */
  readonly cases?: string[];
  /** Only the cases of these test files are compared; absent compares every case. */
  readonly files?: string[];
}

/** The base's modules `caseMotion` could find moved, each in the base's order. */
export interface NativeMotionModules {
  readonly moved: readonly string[];
  /** Held by the base alone. */
  readonly unread: readonly string[];
  /** Crossed by a compared base case. */
  readonly cased: readonly string[];
}

export interface NativeCaseMotion {
  /** `null` when either side's cases are not in the set spelling the addon opens. */
  motionModules(base: NativeMotionSide, now: NativeMotionSide): NativeMotionModules | null;
}

export interface NativeJourneyProjection {
  readonly tests: readonly {
    readonly id: string;
    readonly file: string;
    readonly name: string;
    readonly stopped?: boolean | null;
    /** Every item the case said, unresolved, as `tests.said` holds them; absent where nobody listened. */
    readonly said?: string | null;
    /** `ExecutionTest.duration`; absent where no runner timed the case. */
    readonly duration?: number | null;
    /** `ExecutionTest.limit`; absent where none was read. */
    readonly limit?: number | null;
  }[];
  /** Each set an asked region names, once: indices into `tests`, ascending. Absent from an addon built before sets were shared. */
  readonly sets?: readonly Uint32Array[];
  /** Each text an asked region names as its kind, name or path, once. Absent from an addon built before regions crossed as columns. */
  readonly texts?: readonly string[];
  /** The changed files the journey holds a row for, in the order asked. */
  readonly modules: readonly string[];
  /**
   * The regions of `modules` as columns, one entry per region: `blocks` says where each module's start, one
   * more entry than modules; a kind, name or path is a place in `texts`; `called` and `overwritten` are places
   * in `sets`, `NO_SET` where the region has none.
   */
  readonly regions: {
    readonly blocks: Uint32Array;
    readonly kind: Uint32Array;
    readonly name: Uint32Array;
    readonly path: Uint32Array;
    readonly startLine: Uint32Array;
    readonly endLine: Uint32Array;
    readonly source: Uint8Array;
    readonly loaded: Uint8Array;
    /** The cases that entered the region; `NO_SET` for a region the change did not ask about. */
    readonly called: Uint32Array;
    /** The cases whose crossing of the region is not known, none of them in `called`'s; `NO_SET` where `called` is. */
    readonly overwritten: Uint32Array;
  };
  /** Every file the journey holds a row for. */
  readonly files: readonly string[];
}

/** One region of a module, as the transform that placed its probes cut it. */
export type NativeRegion = NativeJourneyModule['blocks'][number];

/** One module a run's cases named, cut again from the checkout, as the fold reads it. */
export interface NativeJourneyModule {
  readonly id: string;
  readonly file: string;
  /** In ordinal order; empty for a module whose ordinals cannot be read. */
  readonly blocks: readonly {
    readonly kind: string;
    readonly name: string;
    readonly path: string;
    /** Zero for a region with no line of any file. */
    readonly startLine: number;
    readonly endLine: number;
    readonly source: boolean;
  }[];
  /**
   * Each region's owner, as its position among `blocks`, always before it, or
   * `NO_OWNER`; absent where the cut named none.
   */
  readonly owners?: readonly number[];
}

export interface NativeJourneyFold {
  readonly bytes: Buffer;
  readonly tests: number;
  readonly modules: number;
  readonly crossings: number;
  readonly passes: number;
  /** Modules a case ran that no record holds: a change there selects nothing. */
  readonly unrecorded: readonly string[];
  /** Part files that ran code under no journey a case handed out. */
  readonly unclaimed: readonly string[];
  /** Heads that wrote parts in the run before and none in this one; absent with no run before. */
  readonly silent?: readonly string[];
}

export type NativeJourneyFoldResult = Omit<NativeJourneyFold, 'bytes'>;

export interface NativeJourneyStitch {
  readonly bytes: Buffer;
  readonly tests: number;
  readonly modules: number;
  readonly crossings: number;
  readonly shards: number;
  /** Files two shards cut into different regions, read at the regions both hold. */
  readonly renumbered: readonly string[];
  /** Over every shard; absent when a shard does not carry them. */
  readonly unrecorded?: readonly string[];
  /** Over every shard; absent when a shard does not carry them. */
  readonly unclaimed?: readonly string[];
  /** Over every shard; absent when a shard had no run before to compare with. */
  readonly silent?: readonly string[];
}

export type NativeJourneyStitchResult = Omit<NativeJourneyStitch, 'bytes'>;

/** One run's case journals, read once into the cases they name (`native/src/case_run.rs`). */
/**
 * The modules a case fold is over, as columns: a region's kind, name and path
 * are indexes into `strings`, each string handed over once; `blocks` says where
 * each module's regions start, one more entry than modules; an owner is the
 * region's position among its module's regions, or `NO_OWNER`.
 */
export interface NativeFoldModules {
  ids: string[];
  files: string[];
  blocks: Uint32Array;
  ordinal: Uint32Array;
  kind: Uint32Array;
  name: Uint32Array;
  path: Uint32Array;
  start: Uint32Array;
  end: Uint32Array;
  source: Uint8Array;
  owner: Uint32Array;
  strings: string[];
}

export interface NativeCaseJournals {
  /** Every case, in the case index's order; `runner` is the id its runner gave it. */
  cases(): { id: string; file: string; name: string; runner: string; project?: string | null }[];
  /** What Eyes handed the cases that watched, each journal as JSON text; `null` when none did. */
  eyes(): { watched: string[]; journals: { case: string; attempt: number; journal: string }[] } | null;
  /**
   * The case index's bytes over `modules`; `readings` join a reading into its file's record, a land
   * of `0xFFFFFFFF` where the region has no place there; `durations` and
   * `limits` follow `cases()`, `NaN` where the runner reported none;
   * `budgetBytes` bounds the test-by-region relation one slice holds.
   */
  fold(
    modules: NativeFoldModules,
    readings: { id: string; target: string; lands: number[] }[],
    durations: number[],
    limits: number[],
    budgetBytes?: number,
  ): Promise<{ bytes: Buffer; passes: number; crossings: number; attempts?: Buffer | null }>;
}

/** One module's edit between two texts, as git's `-U0` hunks and the selector's reading. */
export interface NativeCaseEdit {
  readonly hunks: readonly Hunk[];
  readonly reading?: string;
}

/** What a run knows about the test files it was handed, as the native layering reads it (`native/src/case_layer_napi.rs`). */
export interface NativeCaseRunFiles {
  readonly ran: readonly string[];
  readonly finished: readonly string[];
  /** The cases the run ran, where its index may also hold ones it only carried; absent when it holds only its own. */
  readonly cases?: readonly string[];
  /** A held test file is present when it is on disk under this root. */
  readonly presentUnder?: string;
  /** A held test file is present when it is one of these; wins over `presentUnder`. With neither, every one is. */
  readonly presentAmong?: readonly string[];
  readonly sameText?: readonly string[];
  readonly sameBeforeText?: readonly string[];
  readonly base?: Uint8Array;
  readonly before: boolean;
}

export interface NativeCaseLayers {
  readonly merged: Buffer;
  readonly cases: string[];
  readonly last: string[];
  readonly announced: string[];
  readonly before?: Buffer | null;
  /** The file of every module `before` holds, in its order; empty without one. */
  readonly beforeModules: string[];
  readonly unlined: string[];
}

/** The run a lay names in the last-run section, and what the record held of the runs before it. */
export interface NativeCaseRunGiven {
  /** The last-run section the record held. */
  readonly prior?: Uint8Array | undefined;
  /** The before layer the record held. */
  readonly before?: Uint8Array | undefined;
  /** The commit the run was made at. */
  readonly commit?: string | undefined;
  /** The commit the record's snapshot stands at. */
  readonly stands?: string | undefined;
  /** When the run is laid. */
  readonly at: string;
  /** The text the snapshot names each module of the record's index at, as `[file, digest]`. */
  readonly texts?: string[][];
}

export interface NativeCaseRunLaid {
  readonly merged: Buffer;
  readonly cases: string[];
  readonly announced: string[];
  readonly last: Buffer;
  readonly before?: Buffer | null;
  readonly readings?: Buffer | null;
}

/** One region of a cut, as the addon compares two cuts. */
export interface NativeCaseRegion {
  readonly kind: string;
  readonly name: string;
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
}

/** A module's rows as a cut no case has entered yet. */
export interface NativeCaseCut {
  readonly file: string;
  readonly blocks: NativeJourneyModule['blocks'];
  readonly owners: readonly number[];
}

interface NativeRustRegion {
  readonly id: string;
  readonly ordinals: Uint32Array;
}

/** Cargo's observed reach by test and its compilation inputs by test file. */
export interface NativeRustCoverage {
  /** One entry per profile group. A missing, empty or cut-short profile leaves its case unknown. */
  readonly entered: readonly (readonly NativeRustRegion[] | null)[];
  readonly inputs: readonly NativeRustRegion[];
}
