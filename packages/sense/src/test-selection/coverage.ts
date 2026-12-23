// compass: variance-authority.reach
/**
 * The model of a suite's recording: its modules, the regions each was cut into,
 * and the test files that entered them. Types only, so a reader that names the
 * model loads nothing.
 */

import type { BlockKind } from '../instrument/index.js';
import type { FilePhases } from './reported-time.js';
import type { StartedPrograms } from './started-programs.js';

/**
 * The lines of the source a region was written on, inclusive — or neither.
 *
 * A transform is free to write text nobody wrote: esbuild lowers a decorator by
 * prepending the helpers it calls, and the map it hands back gives them no
 * origin. Their regions are real — the build runs them and the probes count
 * them — but they are nowhere in the file a diff is written against. Absent is
 * the honest record: a line would be a place the region was never written,
 * and the narrowest phantom there decides what an edit to it selects.
 */
export type WrittenLines =
  | { readonly startLine: number; readonly endLine: number }
  | { readonly startLine?: never; readonly endLine?: never };

/**
 * One region of a module's row: where the region sits among its module's
 * regions, the source lines it was written on, if any, and the test files that
 * entered it.
 */
export type CoverageBlock = CoverageRegion & WrittenLines;

interface CoverageRegion {
  readonly ordinal: number;
  readonly kind: BlockKind;
  /** Ordinal of the enclosing arrival region; absent only on the module root. */
  readonly owner?: number;
  /** Identity of this region's source after child-region bodies are excluded. */
  readonly digest: string;
  readonly name: string;
  readonly path: string;
  /** False for a synthesized control-flow region with no source of its own. */
  readonly source: boolean;
  readonly testFiles: readonly string[];
  /**
   * The test files this region had already been entered for before their first
   * test ran: a consequence of loading the module, not of anything a test did.
   * A function here is a side effect of import, and a suite whose order can
   * change is a suite that will see it at different times. Absent when no file
   * had: every producer records the fact, so an empty list and no list say the
   * same thing.
   */
  readonly loadedBy?: readonly string[];
}

/** One module of a suite's record: its text's digest and the blocks it was cut into, each with the test files that entered it. */
export interface CoverageModule {
  readonly file: string;
  /**
   * Digest of the module's text as it is on disk: the text whose lines the
   * blocks are coordinates in, and what a later run compares against to know
   * whether those coordinates still hold.
   */
  readonly sourceDigest: string;
  /**
   * The git blob name of that same text, as the source index names a file: a
   * reader asks the index whether the tree still holds the text the blocks were
   * cut from. Absent where the row was recorded without one.
   */
  readonly sourceBlob?: string;
  /** False records module-level unknown evidence; consumers widen without consulting its blocks. */
  readonly instrumented: boolean;
  readonly blocks: readonly CoverageBlock[];
}

/** One named input whose identity is a precondition of a test observation. */
export interface CoveragePrecondition {
  /** A repository path or caller-owned domain name. */
  readonly name: string;
  readonly digest: string;
}

/** What one whole test-file observation can honestly claim. */
export interface CoverageTest {
  readonly file: string;
  /** False means this generation is an upper-bound contribution and cannot justify exclusion. */
  readonly complete: boolean;
  /** Test source, mocks, hooks, setup, configuration, and supplied knowledge. */
  readonly preconditions: readonly CoveragePrecondition[];
  /**
   * Milliseconds the runner reported for the file: Vitest's file result, Jest's
   * `perfStats.runtime`, Rstest's file duration. Nothing here times a test.
   * Absent when the runner reported none, and a snapshot stores it to the whole
   * millisecond.
   */
  readonly duration?: number;
  /**
   * Where the file's time went, phase by phase, as the runner timed it.
   * Absent when it reported none of them.
   */
  readonly phases?: FilePhases;
  /**
   * When the runner started the file, in milliseconds since the epoch: the
   * earliest start of its attempts, which is where a timeline places it.
   * Absent when the runner gave none; a snapshot stores it to the whole
   * millisecond.
   */
  readonly start?: number;
  /**
   * The worker lane the runner ran the file on, counted from 0: the lane of
   * the attempt `start` names. Absent when the runner gave none.
   */
  readonly lane?: number;
  /**
   * The Node programs the file's process started, whose own loads this record
   * does not hold. Absent when nobody watched, which is not the same as none.
   */
  readonly startedPrograms?: StartedPrograms;
}

/**
 * The execution journal as a whole: every test the recording held, every module
 * it instrumented, and for each region of a module the tests that entered it.
 *
 * One presence bit per region and test is the entire record; what a run reads
 * off it — where two subjects parted, which subjects a diff reaches, the places
 * each subject entered — is derived from these lists and never written back.
 */
export interface TestCoverage {
  readonly version: 3;
  /** Probe recipe that produced every block and crossing in this snapshot. */
  readonly instrumentation: string;
  /**
   * The commit this snapshot was recorded at — its position in time and space,
   * and the ref a caller diffs against to learn what has changed since.
   *
   * Absent when the recording happened outside a checkout. An index that cannot
   * say where it is cannot be diffed against, so a caller holding one has no
   * grounds to narrow anything and runs the suite it would have run anyway.
   */
  readonly commit?: string;
  readonly tests: readonly CoverageTest[];
  readonly modules: readonly CoverageModule[];
}
