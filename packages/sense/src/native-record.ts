import type { NativeRegion } from './native-journey.js';
import type { NativeRunCrossed } from './native-run-crossings.js';

/** One shard a combine read, in the order the shards were named. */
/** A test a change selects, as a selector holds it before any pass is read. */
export interface Obligation {
  test: string;
  kinds: string[];
  incomplete: boolean;
  unheld: boolean;
}

export interface NativeCombinedShard {
  readonly path: string;
  /** The commit the shard names: its coverage's, or its last-run layer's. */
  readonly commit?: string | null;
  /** The test files its coverage recorded; for a shard that measured nothing, the files its last run ran. */
  readonly files: readonly string[];
  /** Whether the shard holds coverage. */
  readonly measured: boolean;
  /** Whether the shard's cases are in the combined index: it kept a case index and observed something. */
  readonly cased: boolean;
}

/** What `combineRecords` wrote: one record, as one unsharded run of the shards would have written it. */
export interface NativeCombinedRecord {
  readonly shards: readonly NativeCombinedShard[];
  /** Test files with coverage, over every shard. */
  readonly tests: number;
  readonly modules: number;
  readonly crossings: number;
  /** Cases in the folded index; absent when no shard kept cases. */
  readonly cases?: number | null;
  readonly commit?: string | null;
  /** Files two shards' case indexes cut into different regions. */
  readonly renumbered: readonly string[];
  /** The record every shard's selection read: `none`, a `sha256:` digest, or `unknown` when a shard named none. */
  readonly read?: string | null;
  /** Shards whose record names its read `unknown`, so no read of theirs was checked against the others'. */
  readonly unchecked: readonly string[];
  /** The modules the shards describe two ways over one text, when nothing was written: fold again with their cut. */
  readonly disputed?: { readonly instrumentation: string; readonly files: readonly string[] } | null;
}

/**
 * One run's coverage as columns, for `encodeCoverage`: words already the record's, and a region's
 * crossers named by index into `members`. Each `*Offsets` column, and `testPreconditions` and
 * `moduleBlocks`, holds one more entry than the rows it splits.
 */
export interface NativeCoverageRows {
  readonly instrumentation: string;
  readonly commit?: string;
  readonly testPath: string[];
  readonly testComplete: Uint8Array;
  readonly testDuration: Uint32Array;
  readonly testPhases: Uint32Array;
  readonly testStart: Uint32Array;
  readonly testLane: Uint32Array;
  readonly testWatch: Uint8Array;
  readonly testStarted: Uint32Array;
  /** What `startedCaller` and `startedProgram` index, each path once. */
  readonly startedStrings: string[];
  readonly startedCaller: Uint32Array;
  readonly startedProgram: Uint32Array;
  readonly testPreconditions: Uint32Array;
  readonly preconditionName: string[];
  readonly preconditionDigest: string[];
  readonly modulePath: string[];
  readonly moduleSource: string[];
  readonly moduleBlob: (string | null)[];
  readonly moduleInstrumented: Uint8Array;
  readonly moduleBlocks: Uint32Array;
  readonly blockOrdinal: Uint32Array;
  readonly blockKind: Uint8Array;
  readonly blockOwner: Uint32Array;
  /** A region's digest, name and path, as indexes into `blockStrings`. */
  readonly blockDigest: Uint32Array;
  readonly blockName: Uint32Array;
  readonly blockPath: Uint32Array;
  /** The strings regions name, each once. */
  readonly blockStrings: string[];
  readonly blockStart: Uint32Array;
  readonly blockEnd: Uint32Array;
  readonly blockSource: Uint8Array;
  readonly members: string[];
  readonly calledOffsets: Uint32Array;
  readonly called: Uint32Array;
  readonly loadedOffsets: Uint32Array;
  readonly loaded: Uint32Array;
  /** A run's crossings, read in place of `members`, `called` and `loaded`, which are then empty. */
  readonly crossed?: NativeRunCrossed;
}

/** What the addon answers about records: combining shards, laying one over another, and joining one file's regions. */
export interface NativeRecords {
  /**
   * The coverage record `rows` describe: tests and modules by path, regions by ordinal, preconditions
   * and crossers sorted and distinct. A test file twice, or a crosser no test row holds, throws.
   */
  encodeCoverage?(rows: NativeCoverageRows): Buffer;
  /**
   * What each test file of `rows` ran over, as `[file, digest]` in row order: every module some
   * region of which it crossed or loaded, at its source digest, and its preconditions.
   */
  coverageInputs?(rows: NativeCoverageRows): string[][];
  /**
   * Fold shard records into the one record at `output`: coverage, cases and their parts, and nothing else.
   * Shards whose records name two records their runs started from fail as unstable sharding.
   * Shards that describe a module two ways over one text write nothing and name it `disputed`;
   * `cut`, a record with no tests holding the checkout's cut of those modules, settles them.
   */
  combineRecords?(paths: string[], output: string, cut?: Buffer): NativeCombinedRecord;
  /**
   * The record `current` laid over the record `previous`; `null` where `previous` measured nothing.
   * A `previous` this build cannot read, or one under other probes, throws the reason.
   * `recut` is the modules whose text moved on disk, cut again in it: a record under `current`'s probes,
   * with no tests. `readings` says, per edit keyed by `editKey`, what it reached; an edit with no reading
   * reaches every region whose text moved. `cases` is the run's case index, where `current` carries none.
   * `drop` names the tests of `previous` that leave it with everything they entered.
   */
  layRecords?(
    previous: Buffer,
    current: Buffer,
    options?: {
      readonly recut?: Buffer;
      readonly readings?: Readonly<Record<string, 'none' | 'bodies' | 'load'>>;
      readonly cases?: Buffer;
      readonly drop?: string[];
    },
  ): Buffer | null;
  /**
   * Of the local record at `file`, the tests among `asked` whose last run passed over everything as it
   * is now (`held`), and every test whose last run failed or did not finish; `null` when it does not read.
   * `since` is the commits those tests were charged from: one whose glob or declared fixture a change
   * from there reaches is not held.
   */
  regionDigests?(text: string, regions: number[]): (string | null)[];
  RecordDigest?: new () => { update(bytes: Uint8Array): void; digest(): string };
  /** Which of `files` no longer holds the text its digest names, under `root`. */
  goneTexts?(root: string, files: string[], digests: string[]): boolean[];
  localEntries?(root: string, file: string, asked: Obligation[], since: string[], noGit: boolean): { held: string[]; failed: string[] } | null;
  /**
   * The passes of the local record at `file` that a run may not carry: each entered a region the disk no
   * longer holds, or one of a file in `files` that the run read at another digest than the disk has.
   */
  movedEntries?(root: string, file: string, files: string[], digests: string[]): string[] | null;
  /** Whether `commit` holds each of `files` at the digest a run read it at; a file it lacks counts only when git ignores it. */
  ranAtCommit?(root: string, commit: string, files: string[], digests: string[]): boolean;
  /** Whether one of `tests` imports, declares or runs under one of the edited `files`; `null` where the source graph cannot say. */
  runRestsOn?(root: string, tests: string[], files: string[], noGit: boolean): boolean | null;
  /**
   * The case readings section once a run is laid over the record's, as `layReadings` documents it;
   * `null` when nothing is left to write. `fresh` absent is no run; `same` the files the run recorded
   * from the text the landed index holds, and `inputs` each test file's `[file, digest]`.
   */
  layReadings?(
    kept: Buffer | undefined,
    previous: Buffer | undefined,
    landed: Buffer | undefined,
    cases: string[],
    fresh: Buffer | undefined,
    announced: string[],
    same: string[],
    inputs: [string, string][] | undefined,
  ): Buffer | null;
  /**
   * Every reading `section` keeps of case `id`, newest first, as `readingsOf` documents it; `null`
   * when it keeps none of the case. A region's value is absent where the case's lines name none.
   */
  readingsOfCase?(
    section: Buffer,
    index: Buffer | undefined,
    id: string,
  ): { count: number; stopped?: boolean; regions: { module: string; name: string; path: string; start: number; end: number; value?: number }[] }[] | null;
  /** The first `limit` cases `section` keeps both a passing and a throwing reading of, apart from `skip`, as `ranBothWays` documents it. */
  casesRanBothWays?(section: Buffer, limit: number, skip: string[]): { cases: { id: string; passed: number; threw: number }[]; total: number };
  /** The readings section of each case's attempts in `index`, its attempts' ids in the order they ran, as `retriedReadings` documents it. */
  attemptReadings?(index: Uint8Array, cases: { id: string; attempts: string[] }[]): Buffer;
  /**
   * The regions case `id` crossed as `index` holds its newest run, as `newestRegions` documents it;
   * `null` when the index holds no such case.
   */
  newestRegionsOfCase?(
    index: Buffer,
    id: string,
  ): { module: string; name: string; path: string; start: number; end: number; value?: number }[] | null;
  /** The paths case `id` visited and the visits each region ran on, by place in `paths`, as `visitedRegions` documents it. */
  visitedRegionsOfCase?(
    index: Buffer,
    id: string,
  ): { paths: string[]; regions: { region: { module: string; name: string; path: string; start: number; end: number; value?: number }; on: number[] }[] } | null;
  /**
   * Where each region of `inventories` lands among `table`'s, one file's own cut, by position:
   * at the region of its shape, else at the innermost source region enclosing it; `null` where none does.
   */
  landRegions?(table: NativeRegion[], inventories: NativeRegion[][]): (number | null)[][];
}
