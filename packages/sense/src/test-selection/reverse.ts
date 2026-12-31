// compass: variance-authority.reach.crossings
import { RUNTIME_EDGES, affectedBy, type Relations } from '@variance-authority/core/relate';
import { blocksChargedAt } from './blocks-around.js';
import { regionAddress } from './carried-rows.js';
import { blocksOfTarget, type SourceTestTarget } from './source-target.js';
import { ownedBlocks } from './shadowed.js';
import { overwrittenIn } from './overwritten.js';
import { outside, sameCases, stoppedIn } from './stopped.js';
import { sameUnentered, unenteredOn, type Unentered } from './unentered.js';
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { AskedEndpoint } from './case-endpoints.js';
import type { Said } from './case-said.js';
import type { CaseTime } from './case-times.js';
import type { ReachRecord } from './range-state.js';

/** One recorded case: who it is, where it is declared, and whether its journey ended. */
export interface ExecutionTest {
  /** Stable producer identity; names are not required to be unique. */
  readonly id: string;
  readonly file: string;
  readonly name: string;
  /**
   * Whether the case's journey was cut short: its body threw, rejected or never
   * settled. A stopped case recorded the places it reached and nothing past
   * them, so no reader may take its absence from a region as proof it would not
   * go there. `false` is a case seen to finish. Absent when the producer could
   * not see how its cases settled, which is neither.
   */
  readonly stopped?: boolean;
  /**
   * How long the case ran, in whole milliseconds, as its runner reported it —
   * summed over every project that ran it. Absent when a runner reported none,
   * which is not zero.
   */
  readonly duration?: number;
  /**
   * The milliseconds the case ran under, as the harness read them off its runner
   * — the longest, where its frames name more than one. Absent where none could
   * be read or the runner sets none, which is not a case that cannot time out.
   */
  readonly limit?: number;
  /**
   * Every statement of the case's body as {@link CaseTime} keeps it, in the order the case first
   * reached them. Absent where the file was not cut, which is not a time of zero.
   */
  readonly times?: readonly CaseTime[];
  /**
   * The endpoints of the application's own origin the case's pages asked, each once for each who
   * answered it, in the order first asked; `[]` is a case that asked none. Playwright's is the
   * driver that keeps them; absent for a case of any other, which is not a case that asked none.
   */
  readonly endpoints?: readonly AskedEndpoint[];
  /** Every item the case said it arranged, unresolved; `[]` is heard-nothing, absent is unheard. */
  readonly said?: Said;
}

export interface ExecutionCrossing {
  /** Index into `ExecutionIndex.tests`. */
  readonly test: number;
  /** Observed call-stack depth from the test to this region. */
  readonly distance: number;
  /**
   * True when the region was entered while its module was evaluating, rather
   * than because the test called into it.
   *
   * A module initializes once per realm and its initialization is attributed to
   * every test that consumed the module, which is what
   * [`selecting.md`](https://variance-authority.dev/docs/selecting) asks for: over-include, so a
   * change cannot skip a test. A reader asking what a test *exercised* needs the
   * opposite direction, and cannot recover it from a crossing that does not say
   * which of the two it was. `CoverageBlock.loadedBy` records the same fact for
   * a whole test file; this is its per-case spelling. Absent means the producer
   * does not distinguish them, which is read as an ordinary crossing.
   */
  readonly loaded?: boolean;
  /**
   * True when whether the case crossed the region is not known: the record was
   * cut to a text an edit wrote over the region the case was measured at, so it
   * ran another text there. A selection reads it as a crossing, which runs the
   * case: over-include, never a skip. A reader that names the cases that ran a
   * region names none of these, and reads none of them as absence either.
   */
  readonly overwritten?: true;
}

/** One region of a module, and the cases that entered it. */
export interface ExecutionBlock {
  readonly kind: string;
  readonly name: string;
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
  /** False for a synthesized region with no source of its own. */
  readonly source: boolean;
  /**
   * The region ran while its module evaluated, in at least one recorded file.
   *
   * Which cases that was is not in `crossings`, and is not recorded at all. A
   * module evaluates once per realm, for whichever case imported it first, so a
   * set of cases here names an import order rather than a test; the file graph
   * answers the question it was standing in for — every case whose file
   * imports the module — and reads a mock the way the rest of selection does.
   * Absent on a region that never ran during load, and on an index whose
   * producer writes load time per crossing instead
   * ({@link ExecutionCrossing.loaded}).
   */
  readonly loaded?: true;
  /** Cases that called into the region. */
  readonly crossings: readonly ExecutionCrossing[];
}

/** One recorded source file: its path and every region the instrumenter opened in it. */
export interface ExecutionModule {
  readonly file: string;
  readonly blocks: readonly ExecutionBlock[];
}

/** Runner-independent execution data supplied by a collector or editor integration. */
export interface ExecutionIndex {
  readonly tests: readonly ExecutionTest[];
  readonly modules: readonly ExecutionModule[];
}

/** One named test that reached requested source, carrying its nearest observation. */
export interface CoveringTest extends ExecutionTest {
  /** Shortest observed call-stack depth to the requested source region. */
  readonly distance: number;
  /**
   * Named because its file imports a module whose region ran while it
   * evaluated, not because the case called into the region.
   */
  readonly loaded?: true;
}

/** What a reading of the record may consult besides the record itself. */
export interface CoveringOptions {
  /**
   * The file graph. A region that ran only while its module evaluated names
   * the cases whose files import the module through it ({@link
   * ExecutionBlock.loaded}); without it or {@link CoveringOptions.loadedBy}
   * those cases are not named, and {@link ranWhileLoading} says the list is
   * short.
   */
  readonly relations?: Relations;
  /**
   * The test files the record says loaded the module asked about
   * (`testFilesLoadingFromView`). Their cases are named on a region that ran
   * while it evaluated, in place of those the file graph names; absent or
   * empty leaves the graph to name them. A file that mocks the module is none.
   */
  readonly loadedBy?: readonly string[];
  /**
   * The test files the record says loaded one region while its module
   * evaluated (`loadersByRegion`), by the region's address (`regionAddresses`).
   * They stand in for {@link CoveringOptions.loadedBy} on that region; empty leaves it the module's.
   */
  readonly loadedIn?: (address: string) => readonly string[];
  /** The cases {@link coveringTestsInFile} names, whose ranges fold over what is left; absent keeps every case. */
  readonly keep?: (test: CoveringTest) => boolean;
}

/**
 * A run of adjacent lines every named test agrees on, and the tests themselves.
 *
 * The answer to *what does the suite claim about this file* has to be per range
 * rather than per line, because a file of four hundred lines and one boundary is
 * two answers and not four hundred. Adjacent ranges whose test lists are
 * identical are folded into one, so a range boundary is a place where the claim
 * on the code actually changes — including the change from several tests to
 * none, which is how an unclaimed region is seen at all.
 */
export interface SourceTestRange {
  readonly startLine: number;
  readonly endLine: number;
  /** Named tests shared by every line in this inclusive range. */
  readonly tests: readonly CoveringTest[];
  /** The range ran while its module evaluated; see {@link ExecutionBlock.loaded}. */
  readonly loaded?: true;
  /** Cases that could have reached the range and stopped first; see {@link stoppedBefore}. */
  readonly stopped?: readonly ExecutionTest[];
  /** On a range that names cases: its regions no case entered, which no line of their own shows; see `unentered.ts`. */
  readonly unentered?: readonly Unentered[];
  /** Cases whose run of the range is not known, none of them named; see `overwritten.ts`. */
  readonly overwritten?: readonly ExecutionTest[];
}

/** Find named tests that reached a source line, lines or scope, nearest first. */
export function coveringTests(
  index: ExecutionIndex,
  target: SourceTestTarget,
  options: CoveringOptions = {},
): readonly CoveringTest[] {
  const module = index.modules.find((candidate) => candidate.file === target.file);
  if (module === undefined) return [];
  const owned = ownedBlocks(index, module, options.relations, options.loadedBy);
  const blocks = blocksOfTarget(owned, target);
  return withLoaders(testsForBlocks(index, blocks), blocks, loadersAt(index, module.file, owned, options)(blocks));
}

/**
 * Whether the region a target names ran while its module evaluated.
 *
 * The cases that loaded it are named only through the file graph and the
 * record's loaders, so a reader that asked {@link coveringTests} without them
 * holds a list that may be short,
 * and this is how it finds out. An empty list and a region that only ran
 * during load are opposite answers to *did anything go here*. With a graph, a
 * run the graph lays to a mock alone does not count: see `loadOwned`.
 */
export function ranWhileLoading(index: ExecutionIndex, target: SourceTestTarget, options: CoveringOptions = {}): boolean {
  const module = index.modules.find((candidate) => candidate.file === target.file);
  return module !== undefined && blocksOfTarget(ownedBlocks(index, module, options.relations, options.loadedBy), target).some((block) => block.loaded === true);
}

/**
 * The cases that could have reached a target and stopped before entering it.
 *
 * A case that threw, rejected or timed out recorded the places it reached and
 * nothing past them, so its absence from a region is not evidence. Where no
 * case entered the target, a non-empty answer makes it a hole, a place the
 * record cannot see, and an empty one makes it unwalked. Absent when that
 * cannot be told: see `stoppedIn` in `stopped.ts`.
 */
export function stoppedBefore(
  index: ExecutionIndex,
  target: SourceTestTarget,
  options: CoveringOptions = {},
): readonly ExecutionTest[] | undefined {
  const module = index.modules.find((candidate) => candidate.file === target.file);
  if (module === undefined) return undefined;
  return outside(index, stoppedIn(index, module, options.relations), blocksOfTarget(ownedBlocks(index, module, options.relations, options.loadedBy), target));
}

/** Find named tests for every indexed source line, grouped into equal adjacent ranges. */
export function coveringTestsInFile(
  index: ExecutionIndex,
  file: string,
  options: CoveringOptions = {},
): readonly SourceTestRange[] {
  const module = index.modules.find((candidate) => candidate.file === file);
  if (module === undefined) return [];
  const stopped = stoppedIn(index, module, options.relations);
  const blocksOwned = ownedBlocks(index, module, options.relations, options.loadedBy);
  const loaders = loadersAt(index, file, blocksOwned, options);

  const boundaries = new Set<number>();
  for (const block of blocksOwned) {
    // A first or last line can charge the region around it, so each is a range of its own.
    if (block.startLine >= 1) for (const line of [block.startLine, block.startLine + 1, block.endLine, block.endLine + 1]) boundaries.add(line);
  }

  const lines = [...boundaries].sort((left, right) => left - right);
  const ranges: SourceTestRange[] = [];
  for (let at = 0; at < lines.length - 1; at += 1) {
    const startLine = lines[at]!;
    const endLine = lines[at + 1]! - 1;
    const blocks = blocksChargedAt(blocksOwned, startLine);
    if (blocks.length === 0) continue;
    const named = withLoaders(testsForBlocks(index, blocks), blocks, loaders(blocks));
    const tests = options.keep === undefined ? named : named.filter(options.keep);
    const loaded = blocks.some((block) => block.loaded === true);
    const short = outside(index, stopped, blocks);
    const unknown = overwrittenIn(index, blocks);
    const unentered = unenteredOn(blocks, tests.length, (block) => blockRecord(index, stopped, block));
    const previous = ranges.at(-1);
    if (
      previous !== undefined &&
      previous.endLine + 1 === startLine &&
      (previous.loaded === true) === loaded &&
      sameTests(previous.tests, tests) &&
      sameCases(previous.stopped, short) &&
      sameCases(previous.overwritten, unknown) &&
      sameUnentered(previous.unentered, unentered)
    ) {
      ranges[ranges.length - 1] = { ...previous, endLine };
    } else {
      ranges.push({
        startLine,
        endLine,
        tests,
        ...(loaded ? { loaded: true as const } : {}),
        ...(short === undefined ? {} : { stopped: short }),
        ...(unentered === undefined ? {} : { unentered }),
        ...(unknown === undefined ? {} : { overwritten: unknown }),
      });
    }
  }
  return ranges;
}

/** The cases that went into any of `blocks`, nearest first. */
export function testsForBlocks(
  index: ExecutionIndex,
  blocks: readonly ExecutionBlock[],
): readonly CoveringTest[] {
  // A case that called in anywhere on the blocks is a caller, at the distance it
  // called from; only a passenger is placed by its load-time crossings.
  const called = new Map<number, number>();
  const loaded = new Map<number, number>();
  for (const block of blocks) {
    for (const crossing of block.crossings) {
      if (!Number.isInteger(crossing.distance) || crossing.distance < 0) throw invalidDistance();
      if (index.tests[crossing.test] === undefined) throw invalidTest(crossing.test);
      if (crossing.overwritten === true) continue;
      const distance = crossing.loaded === true ? loaded : called;
      const before = distance.get(crossing.test);
      if (before === undefined || crossing.distance < before) distance.set(crossing.test, crossing.distance);
    }
  }
  const passengers = [...loaded].filter(([test]) => !called.has(test));
  return sortTests([
    ...[...called].map(([test, observed]) => ({ ...index.tests[test]!, distance: observed })),
    ...passengers.map(([test, observed]) => ({ ...index.tests[test]!, distance: observed, loaded: true as const })),
  ]);
}

function sameTests(left: readonly CoveringTest[], right: readonly CoveringTest[]): boolean {
  return left.length === right.length
    && left.every((test, at) => test.id === right[at]!.id && test.distance === right[at]!.distance && test.loaded === right[at]!.loaded);
}

/**
 * The cases whose files loaded this module: the record's `loadedBy` where it names any, a spec that reached it
 * through a page included, and a file that shared a realm another loaded it in too; otherwise the importers
 * `affectedBy` walks. Absent when neither names a recorded case: the flag is set only inside a case's run.
 */
export function loadersOf(
  index: ExecutionIndex,
  file: string,
  relations: Relations | undefined,
  loadedBy: readonly string[] = [],
): readonly CoveringTest[] | undefined {
  // A file that mocks the module ran the mock, so its load is not the module's, as `loadOwned` disowns it.
  const files = loadedBy.length > 0
    ? new Set(loadedBy.filter((one) => relations?.shadows.get(one)?.includes(file) !== true))
    : importersOf(relations, file);
  if (files === undefined) return undefined;
  const loaders = index.tests.filter((test) => files.has(test.file));
  if (loaders.length === 0) return undefined;
  return sortTests(loaders.map((test) => ({ ...test, distance: 0, loaded: true as const })));
}

/** The loaders of the regions among some of a module's `regions` that ran during load: each one's own loaded set, or the module's. */
function loadersAt(
  index: ExecutionIndex,
  file: string,
  regions: readonly ExecutionBlock[],
  options: CoveringOptions,
): (blocks: readonly ExecutionBlock[]) => readonly CoveringTest[] | undefined {
  const whole = loadersOf(index, file, options.relations, options.loadedBy);
  const own = options.loadedIn;
  if (own === undefined) return () => whole;
  const seen = new Map<string, number>();
  const addresses = new Map(regions.map((block) => [block, regionAddress(block.name, block.path, seen)] as const));
  return (blocks) => {
    const byId = new Map<string, CoveringTest>();
    for (const block of blocks) {
      if (block.loaded !== true) continue;
      const set = own(addresses.get(block)!);
      for (const test of (set.length > 0 ? loadersOf(index, file, options.relations, set) : whole) ?? []) byId.set(test.id, test);
    }
    return byId.size === 0 ? undefined : sortTests([...byId.values()]);
  };
}

/** The files that import `file` at run time; absent when the graph is, or does not hold it. */
export function importersOf(relations: Relations | undefined, file: string): ReadonlySet<string> | undefined {
  if (relations === undefined) return undefined;
  const affected = affectedBy(relations, [file], { through: RUNTIME_EDGES });
  return affected.missing.length > 0 ? undefined : new Set(affected.files);
}

/** Callers first, then the loaders of any region among `blocks` that ran during load. */
function withLoaders(
  tests: readonly CoveringTest[],
  blocks: readonly ExecutionBlock[],
  loaders: readonly CoveringTest[] | undefined,
): readonly CoveringTest[] {
  if (loaders === undefined || !blocks.some((block) => block.loaded === true)) return tests;
  const called = new Set(tests.map((test) => test.id));
  return [...tests, ...loaders.filter((test) => !called.has(test.id))];
}

function sortTests(tests: CoveringTest[]): readonly CoveringTest[] {
  return tests.sort(nearerTest);
}

/** The order `covering` lists the cases of a region in: the nearest crossing first, then by file, name and id. */
export function nearerTest(left: CoveringTest, right: CoveringTest): number {
  return left.distance - right.distance ||
    codeUnitOrder(left.file, right.file) ||
    codeUnitOrder(left.name, right.name) ||
    codeUnitOrder(left.id, right.id);
}

function invalidDistance(): Error {
  return new Error('invalid execution index: distance must be a non-negative integer');
}

function invalidTest(test: number): Error {
  return new Error(`invalid execution index: test ${test} does not exist`);
}

/** What the record holds on one block, the record its reach is read from by `reachOf`. */
export function blockRecord(index: ExecutionIndex, stopped: ReadonlySet<number> | undefined, block: ExecutionBlock): ReachRecord {
  const short = outside(index, stopped, [block]);
  const unknown = overwrittenIn(index, [block]);
  return {
    tests: testsForBlocks(index, [block]),
    ...(block.loaded === true ? { loaded: true as const } : {}),
    ...(short === undefined ? {} : { stopped: short }),
    ...(unknown === undefined ? {} : { overwritten: unknown }),
  };
}
