/**
 * Who goes here: the tests that crossed one place in the source.
 *
 * [`select.ts`](./select.ts) asks the snapshot a question whose input is a
 * diff, and hands back a set to skip. This asks the same columns a question
 * whose input is a *point* — a file, a line, a declaration, a branch inside one
 * — and hands back the tests that were observed there. The two are not variants
 * of one query. A selection is a decision about work and is read by a runner;
 * a point query is a statement about evidence and is read by somebody about to
 * edit the line, who needs it to name every test that edit would run.
 *
 * ## A line is answered as an edit to it is charged
 *
 * A point query and a selection over the coverage snapshot read a line by one
 * rule, `chargeLine`, and so does the journey selector (`narrowByJourneys`,
 * `select --execution`). A line that opens a region — `if (ready) {`,
 * `const onClick = () => {` — carries the enclosing region's text as well, so
 * the tests that evaluated the condition and never took the branch go to that
 * line, and an edit there selects them. Answered with the branch alone, *who goes to this line* would
 * name fewer tests than a change to it runs, and the person about to edit it
 * would read a skip list the selection does not keep. A line inside a region
 * charges that region alone, and a brace that closes a branch charges the
 * branch and the unwritten `else` placed on it. To ask who *took* a branch, ask
 * by its path: that answer is the branch's own crossings and nothing else.
 *
 * What a point query does not share is the fallback. A line no recorded region
 * holds is reported as unrecorded rather than widened to the module: a
 * selection widens because the file may have grown past the snapshot, and a
 * point is asked of the text the snapshot recorded. A declaration name and a
 * branch path address their region exactly.
 *
 * ## The direction is the one the file is stored in
 *
 * Nothing is scanned and nothing is inverted. `moduleBlocks` cuts a module's
 * regions out of the region columns, `blockSet` names the pool entry for each,
 * and `crossings.members` decompresses that one run — so the cost is a binary
 * search for the path ([`lookup.ts`](./lookup.ts)), the regions of one module,
 * and one pool run per matched region. A point in a 200,000-module snapshot
 * costs what a point in a small one costs.
 *
 * That is the region-to-tests direction, which
 * [ADR-0061](https://github.com/Variance-Authority/variance-authority/blob/main/docs/context/adr/0061-a-crossing-relation-is-interned-not-owned.md)
 * holds is the one the pool answers without a join. The other direction — every
 * module one test entered — has no index and is a scan, which is why hop
 * distance is not computed here and is left to `distanceFromView` over
 * {@link SourceAudience.because}, where a caller who wants it pays for it
 * knowingly.
 *
 * ## What a test is, here
 *
 * A test file. The snapshot's test table is keyed by path, so *which tests* is
 * answered at the granularity the record holds and no finer. Individual test
 * names live in the per-case sidecar every run writes beside it, and
 * [`reverse.ts`](./reverse.ts) is the query over that. A caller wanting names
 * asks this first to find out whether anything reached the point at all, and
 * asks that second.
 *
 * ## No distance is invented
 *
 * There is no depth on a crossing and there will not be one:
 * [ADR-0056](https://github.com/Variance-Authority/variance-authority/blob/main/docs/context/adr/0056-a-journey-is-the-places-visited.md)
 * forecloses a maintained call stack, and `cases.ts` records every crossing at
 * zero for that reason. A point query that sorted its answer by a fabricated
 * number would be sorting by nothing.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import type { BlockKind } from '../instrument/index.js';
import { BLOCK_KINDS } from './format-layout.js';
import type { TestCoverageView } from './format-view.js';
import { chargeLine, rowsOf } from './blocks-around.js';
import { addressKey } from './carried-rows.js';
import { askCoverageFile } from './coverage-file.js';
import { distancesFromView, type DistanceOptions, type TestDistance } from './distance.js';
import { findModules, testPathOf } from './lookup.js';
import type { SelectionCause, SelectionReason } from './narrowing.js';
import { NO_LINE } from './written-lines.js';

/**
 * Where to ask.
 *
 * `file` alone is the whole module: every region it holds, and therefore every
 * test that entered any of it. The other three narrow it, and `line` is given
 * alone: beside `branch` or `function` it addresses a region two different
 * ways, and a caller that means both means neither.
 *
 * `function` is a declaration name path as the journal writes it —
 * `Cart/render`, `applyTier/reduce.arg0` — and matches the region of that
 * declaration itself. Given beside `branch` it scopes the branch to that
 * declaration, which is the only way a structural path like `if#0/else` is
 * unique: the path is unique *within* a declaration and repeats across a file.
 */
export interface SourcePoint {
  /** Repository-relative path, under the name the snapshot holds the module by. */
  readonly file: string;
  /** One-based source line, in the text the snapshot recorded. */
  readonly line?: number;
  /** Declaration name path, exactly as recorded. */
  readonly function?: string;
  /** Structural path inside a declaration, exactly as recorded: `if#0/else`. */
  readonly branch?: string;
}

/** One region the point resolved to. */
export interface SourceRegion {
  readonly kind: BlockKind;
  /** Declaration name path. */
  readonly name: string;
  /** Structural path inside that declaration; `entry` for the declaration itself. */
  readonly path: string;
  readonly startLine: number;
  readonly endLine: number;
  /** How many test files crossed this region. */
  readonly entered: number;
}

/** One test file observed at the point. */
export interface SourceAudienceTest {
  readonly test: string;
  /**
   * Whether this test's own recording is whole.
   *
   * An incomplete row is a test whose journal did not arrive or could not be
   * placed. It is reported rather than dropped: it was observed here, and what
   * it cannot be used for is deciding that something *else* was not.
   */
  readonly complete: boolean;
  /** Which of the matched regions it crossed, by their index in {@link SourceAudience.regions}. */
  readonly regions: readonly number[];
}

/** What the snapshot says about one place in the source. */
export interface SourceAudience {
  /** The path as asked. */
  readonly file: string;
  /**
   * Whether the snapshot holds an instrumented row for this file.
   *
   * False is three different things and the caller has to be told which, so the
   * three are separated: no row at all, a row the build never read
   * (`instrumented: false`), and a row whose regions do not hold the point.
   * {@link SourceAudience.because} is empty in all three and only this field and
   * {@link SourceAudience.regions} tell them apart — a file with rows and no
   * matched region is `recorded: true` with `regions: []`.
   */
  readonly recorded: boolean;
  /** The regions the point resolved to, narrowest first. */
  readonly regions: readonly SourceRegion[];
  /** Every test file that crossed at least one of them, in code-unit order. */
  readonly tests: readonly SourceAudienceTest[];
  /**
   * Test files that had a matched region loaded when they began and entered
   * none of it.
   *
   * A different fact from an empty answer and a useful one: the code was in the
   * process and nothing ran it. That is a dead branch, a guard nobody tripped,
   * or a test that imports the module for something else.
   */
  readonly loaded: readonly string[];
  /**
   * The same answer in the shape `distanceFromView` consumes.
   *
   * A point is a change that has not been made yet, so the reasons are the
   * regions it resolved to and the question *how far is each of these tests
   * from here* is the one `distance.ts` already answers. It is not answered
   * here because it costs a pass over every module in the file to learn what
   * each test entered, which is the cost this module was written to avoid
   * paying by default.
   */
  readonly because: readonly SelectionCause[];
}

/**
 * Ask one place in the source who goes there.
 *
 * Throws when the point is self-contradictory — `line` beside `branch` — and
 * answers rather than throwing for everything else, including a file the
 * snapshot has never heard of. A question about an unrecorded file has an
 * answer, and the answer is *nothing was observed and here is which kind of
 * nothing*.
 */
export function testsReachingFromView(
  coverage: TestCoverageView,
  point: SourcePoint,
): SourceAudience {
  if (point.line !== undefined && point.branch !== undefined) {
    throw new Error('`line` and `branch` address a region two ways; give one');
  }
  if (point.line !== undefined && point.function !== undefined) {
    throw new Error('`line` and `function` address a region two ways; give one');
  }
  if (point.line !== undefined && (!Number.isInteger(point.line) || point.line < 1)) {
    throw new Error('`line` must be a positive integer');
  }

  const rows = findModules(coverage, point.file).filter(
    (module) => coverage.moduleInstrumented.at(module) === 1,
  );
  if (rows.length === 0) {
    return { file: point.file, recorded: false, regions: [], tests: [], loaded: [], because: [] };
  }

  const matched: number[] = [];
  for (const module of rows) {
    const first = coverage.moduleBlocks.at(module);
    const end = coverage.moduleBlocks.at(module + 1);
    for (const block of resolve(coverage, first, end, point)) {
      // A region the transform wrote without an origin is no place in the
      // file, and an answer here is a list of places.
      if (coverage.blockStart.at(block) !== NO_LINE) matched.push(block);
    }
  }
  matched.sort((left, right) => span(coverage, left) - span(coverage, right));

  const regions: SourceRegion[] = [];
  const crossed = new Map<number, number[]>();
  const loadedOnly = new Set<number>();
  for (const [at, block] of matched.entries()) {
    const members = coverage.crossings.members(coverage.blockSet.at(block));
    for (const test of members) {
      const already = crossed.get(test);
      if (already === undefined) crossed.set(test, [at]);
      else already.push(at);
    }
    for (const test of coverage.crossings.members(coverage.blockLoadedSet.at(block))) {
      loadedOnly.add(test);
    }
    regions.push({
      kind: BLOCK_KINDS[coverage.blockKind.at(block)]!,
      name: coverage.string(coverage.blockName.at(block)),
      path: coverage.string(coverage.blockPath.at(block)),
      startLine: coverage.blockStart.at(block),
      endLine: coverage.blockEnd.at(block),
      entered: members.length,
    });
  }

  const tests = [...crossed]
    .map(([test, at]) => ({
      test: coverage.string(coverage.testPath.at(test)),
      complete: coverage.testComplete.at(test) === 1,
      regions: at,
    }))
    .sort((left, right) => codeUnitOrder(left.test, right.test));

  const loaded = [...loadedOnly]
    .filter((test) => !crossed.has(test))
    .map((test) => coverage.string(coverage.testPath.at(test)))
    .sort(codeUnitOrder);

  const because = tests.map((test): SelectionCause => ({
    test: test.test,
    via: test.regions.map((at): SelectionReason => ({
      kind: 'region',
      file: point.file,
      name: regions[at]!.name,
      path: regions[at]!.path,
      startLine: regions[at]!.startLine,
      endLine: regions[at]!.endLine,
    })),
  }));

  return { file: point.file, recorded: true, regions, tests, loaded, because };
}

/**
 * The regions of one module row the point addresses.
 *
 * A line is charged by `chargeLine`, the rule a selection charges a changed
 * line by, so the answer to *who goes to this line* is the set an edit to it
 * would select. A declaration and a branch are the region their name and path
 * address, exactly.
 */
function resolve(
  coverage: TestCoverageView,
  first: number,
  end: number,
  point: SourcePoint,
): readonly number[] {
  const kindOf = (block: number): BlockKind => BLOCK_KINDS[coverage.blockKind.at(block)]!;
  const nameOf = (block: number): string => coverage.string(coverage.blockName.at(block));
  const pathOf = (block: number): string => coverage.string(coverage.blockPath.at(block));

  if (point.branch !== undefined) {
    const found: number[] = [];
    for (let block = first; block < end; block += 1) {
      if (pathOf(block) !== point.branch) continue;
      if (point.function !== undefined && nameOf(block) !== point.function) continue;
      found.push(block);
    }
    return found;
  }

  if (point.function !== undefined && point.line === undefined) {
    const found: number[] = [];
    for (let block = first; block < end; block += 1) {
      // The declaration's own entry region, not the regions inside it:
      // entering the function is crossing the region the walker opens at its
      // head under the structural path `entry`, and its branches are separate
      // questions with separate answers.
      if (kindOf(block) === 'function' && nameOf(block) === point.function && pathOf(block) === ENTRY) {
        found.push(block);
      }
    }
    return found;
  }

  if (point.line === undefined) {
    const found: number[] = [];
    for (let block = first; block < end; block += 1) found.push(block);
    return found;
  }

  // A line is answered with the regions an edit to it would select.
  const found = new Set<number>();
  if (!chargeLine(rowsOf(coverage), first, end, point.line, found)) return [];
  return [...found];
}

/** The structural path the walker opens a declaration's own region under. */
const ENTRY = 'entry';

function span(coverage: TestCoverageView, block: number): number {
  return coverage.blockEnd.at(block) - coverage.blockStart.at(block);
}

/**
 * Which tests were observed at one place in the source.
 *
 * The question a selection cannot be asked: not *what should run because
 * something changed*, but *who goes here*, about a file, a line, a declaration
 * or a branch that nobody has touched. See
 * the file docblock above for how a line is read.
 *
 * Opens the snapshot rather than decoding it. The answer costs a binary search
 * for the path, the regions of that one module, and one pool run per region the
 * point resolved to, so it is the same cost in a repository of two hundred
 * thousand modules as in a repository of ten.
 */
export async function testsReaching(
  file: string,
  point: SourcePoint,
): Promise<SourceAudience> {
  return askCoverageFile(file, (coverage) => testsReachingFromView(coverage, point));
}

/**
 * The test files whose run loaded `file`, as the coverage rows keep them: the
 * loaders of each of its module regions, the reading `distill` takes of the
 * same rows (`loaders_of` in `coverage_rows.rs`). A file that reached the
 * module through a page, not an import, is named here and by no walk of the
 * file graph. Asked of a `region`, the loaders of the regions of that kind
 * and lines alone. Code-unit sorted, each once; empty when no row holds it.
 */
export function testFilesLoadingFromView(
  coverage: TestCoverageView,
  file: string,
  region?: { readonly kind: string; readonly startLine: number; readonly endLine: number },
): readonly string[] {
  const kind = BLOCK_KINDS.indexOf((region?.kind ?? 'module') as (typeof BLOCK_KINDS)[number]);
  const loaders = new Set<number>();
  for (const row of findModules(coverage, file)) {
    const end = coverage.moduleBlocks.at(row + 1);
    for (let block = coverage.moduleBlocks.at(row); block < end; block += 1) {
      if (coverage.blockKind.at(block) !== kind) continue;
      if (region !== undefined && (coverage.blockStart.at(block) !== region.startLine || coverage.blockEnd.at(block) !== region.endLine)) continue;
      for (const test of loadersOfBlock(coverage, block)) loaders.add(test);
      if (region === undefined) break;
    }
  }
  return [...loaders].map((test) => testPathOf(coverage, test)).sort(codeUnitOrder);
}

/** {@link testFilesLoadingFromView} of every module any test file loaded: module → region address (`addressKey`) → its loaders, none for a region no load ran. */
export function loadersByRegion(coverage: TestCoverageView): ReadonlyMap<string, ReadonlyMap<string, readonly string[]>> {
  // The rows name pooled sets, and most modules of a suite share a few of them.
  const pooled = new Map<number, readonly string[]>();
  const loaders = new Map<string, Map<string, readonly string[]>>();
  for (let row = 0; row < coverage.modulePath.length; row += 1) {
    const file = coverage.string(coverage.modulePath.at(row));
    const held = loaders.get(file) ?? new Map<string, readonly string[]>();
    const seen = new Map<string, number>();
    const end = coverage.moduleBlocks.at(row + 1);
    for (let block = coverage.moduleBlocks.at(row); block < end; block += 1) {
      const address = addressKey(`${coverage.string(coverage.blockName.at(block))}\0${coverage.string(coverage.blockPath.at(block))}`, seen);
      const set = coverage.blockLoadedSet.at(block);
      let ran = pooled.get(set);
      if (ran === undefined) pooled.set(set, (ran = [...loadersOfBlock(coverage, block)].map((test) => testPathOf(coverage, test))));
      const before = held.get(address);
      held.set(address, before === undefined ? ran : [...new Set([...before, ...ran])]);
    }
    if (loaders.has(file) || [...held.values()].some((ran) => ran.length > 0)) loaders.set(file, held);
  }
  return loaders;
}

function loadersOfBlock(coverage: TestCoverageView, block: number): Iterable<number> {
  return coverage.crossings.members(coverage.blockLoadedSet.at(block));
}

/**
 * The same answer, and how far each test is from the point in import hops.
 *
 * Separate from {@link testsReaching} because it is a different cost, not a
 * different option. The region-to-tests direction is an address; the
 * test-to-modules direction the walk needs has no index
 * ([ADR-0061](https://github.com/Variance-Authority/variance-authority/blob/main/docs/context/adr/0061-a-crossing-relation-is-interned-not-owned.md)),
 * so placing the answer costs a pass over every region in the snapshot. A
 * caller that wants hops asks for them here and pays for them here.
 *
 * `options.relations` is required in practice: without a graph every test comes
 * back `unmeasured`, which is the honest answer and not a useful one.
 */
export async function distanceToSource(
  file: string,
  point: SourcePoint,
  options: DistanceOptions = {},
): Promise<{ readonly audience: SourceAudience; readonly distances: readonly TestDistance[] }> {
  return (await distancesToSources(file, [point], options))[0]!;
}

/**
 * {@link distanceToSource} for several points, answered in their order. The
 * snapshot is opened once and its regions are passed over once, so a caller
 * that holds many points asks for them here and not one at a time.
 */
export async function distancesToSources(
  file: string,
  points: readonly SourcePoint[],
  options: DistanceOptions = {},
): Promise<readonly { readonly audience: SourceAudience; readonly distances: readonly TestDistance[] }[]> {
  if (points.length === 0) return [];
  return askCoverageFile(file, (coverage) => {
    const audiences = points.map((point) => testsReachingFromView(coverage, point));
    const distances = distancesFromView(
      coverage,
      audiences.map((audience) => ({
        whole: [], entered: audience.tests.map((test) => test.test), unread: [], stale: [], because: audience.because,
      })),
      options,
    );
    return audiences.map((audience, at) => ({ audience, distances: distances[at]! }));
  });
}
