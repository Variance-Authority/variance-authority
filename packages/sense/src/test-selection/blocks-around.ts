/**
 * Where a changed line lands in a module's recorded regions, and the reason a
 * region selected a test.
 *
 * Its own file because two readers ask it: the diff's lines, and the lines the
 * parser says read a changed value (`reading.ts`).
 */

import { BLOCK_KINDS } from './format-layout.js';
import type { TestCoverageView } from './format-view.js';
import { regionLines, type LineRange } from './diff-lines.js';
import { lineRuns, type LineRuns } from './line-runs.js';
import { regionLayout, type RanLines, type RegionLines } from './region-layout.js';
import { NO_LINE } from './written-lines.js';
import type { NativeRegionLayoutHeld } from '../native-region-layout.js';

/** The `region` reason for one recorded block of the module held under `file`. */
export function regionOf(coverage: TestCoverageView, file: string, block: number) {
  return {
    kind: 'region' as const,
    file,
    name: coverage.string(coverage.blockName.at(block)),
    path: coverage.string(coverage.blockPath.at(block)),
    startLine: coverage.blockStart.at(block),
    endLine: coverage.blockEnd.at(block),
  };
}

/** Whether the block is the module's own region, which is every test that loaded the file. */
export function moduleRegion(coverage: TestCoverageView, block: number): boolean {
  return BLOCK_KINDS[coverage.blockKind.at(block)] === 'module';
}

/**
 * Whether the gap an insertion opened lies inside a recorded region other than
 * the module's: one that holds the old lines on both sides of it.
 *
 * The line path charges both neighbours of a gap, because it cannot tell text
 * added inside a function's closing lines from text added after them. A parsed
 * reading can ask the regions instead. A gap it cannot place — at the top of
 * the file, where the two sides are one line — is inside.
 */
export function gapInside(coverage: TestCoverageView, first: number, end: number, range: LineRange): boolean {
  if (range.end !== range.start + 1) return true;
  return layoutOf(rowsOf(coverage), first, end).inside(range.start, range.end);
}

/** The lines the rows from `first` to `end` hold. A region without an origin holds none. */
export function heldLines(rows: RegionSpans, first: number, end: number): LineRuns {
  const held: LineRange[] = [];
  for (let row = first; row < end; row += 1) {
    const start = rows.start(row);
    if (start !== NO_LINE) held.push(regionLines({ startLine: start, endLine: rows.end(row) }));
  }
  return lineRuns(held);
}

/**
 * The ranges a recorded region, the module's own included, holds a line of.
 * The rest are text above the module's first statement or below its last.
 *
 * `blocksAround` answers such a line with the whole module, because in a text
 * the snapshot never saw it is a line the file grew. In the recorded text it is
 * a line the recording placed nowhere: a comment or a blank line the transform
 * gave no origin, which nothing ran.
 */
export function heldRanges(coverage: TestCoverageView, first: number, end: number, ranges: readonly LineRange[]): readonly LineRange[] {
  const held = heldLines(rowsOf(coverage), first, end);
  return ranges.filter((range) => held.meet(range));
}

/**
 * The narrowest region each changed line lands in — decided per line, never per
 * file and never per hunk.
 *
 * Innermost is what makes the journal sharper than the file graph: an edit
 * inside an `onClick` is answered by the handler’s own crossings and not by the
 * module’s. Asked once for everything a diff touched, it inverts. Two hunks — an
 * added import at the top, a line inside that handler — and the module root,
 * which the import matched and which every subject in the bundle crossed, is
 * dropped for containing a block that a *different* hunk matched. One commit,
 * two edits, and the union of *all thirteen* and *one* came back as one: two of
 * `CartCard`’s three stories skipped over a change to what they render.
 *
 * Per hunk is the same bug one size down. A hunk spanning a whole function
 * covers the lines of its inner branch and the lines around them, and the branch
 * being the innermost thing in the hunk does not make the surrounding lines
 * unchanged. A line has exactly one innermost region and the answer is their
 * union, so that is the unit.
 *
 * A line on the first or last line of the narrowest region is not always that
 * region's alone. `const onClick = () => {` opens the handler and is the
 * component's text for everything before the arrow; `}, [a]);` closes it and is
 * the component's for what follows; `if (ready) {` opens the branch and holds
 * the condition, which the enclosing region evaluates. So a line that opens a
 * bracketed region — a function body, a branch, a loop body, a case, a handler —
 * or closes a function charges the enclosing region as well, and its own such
 * lines charge the next one out, until a region holds the line in its interior.
 * A one-line handler among other props is the handler's *and* the line it sits
 * on, so the tests that render the component and never click it are selected
 * when the other props change. The brace that closes a branch has nothing of
 * the enclosing region after it, and charging outwards from it would give every
 * edit to a branch's last line to the tests that never took the branch.
 *
 * Narrowest is not always innermost. On a line where one region closes and a
 * sibling opens — `} else if (score > bonus) {`, `} finally {` — the two meet
 * rather than nest, and the condition the line carries is the text of the
 * region that *opens*. Walked from the narrowest alone the chain stops at the
 * region that ends there, which opens nothing, and the region beginning on that
 * same line is never asked: an edit to the condition of an `else if` is charged
 * to the `then` branch, and every test on the else side lands in the caller's
 * skip list over a line it runs. So a region whose own text is on the line is
 * charged whether or not the chain reached it, and charges the next one out
 * from itself.
 *
 * A continuation — the rest of a block after a branch — begins at a statement
 * and ends where its block ends, so its lines are its own and it never charges
 * outwards. A resume, the rest of an expression after an `await`, shares its
 * first line with the text before the `await`, which is the region around it:
 * when that region spans the same lines it is charged beside the resume, and
 * when it is wider — a function whose body the line is inside — the resume's
 * first line charges it, however many awaits the line holds.
 *
 * Lines are all the snapshot holds, so a region that begins at its first
 * statement rather than at a bracket — a `case` body, a brace-less `if` — is
 * read as sharing its first line with the region around it, whether or not the
 * label or the condition is on that line. That is over-selection, the safe
 * direction, and the price of not recording where on the line a region starts.
 *
 * Narrowest is measured over regions that have source. A synthesized region —
 * the `else` nobody wrote, placed at the closing brace of the `if` — spans zero
 * lines, so it would be the narrowest thing on its line every time, and the
 * tests that took the written branch would be dropped over an edit to the line
 * that closes it. It is a region the line is in, so its crossings are added; it
 * is not a measure of how far the edit reaches, so it never decides alone.
 *
 * A line in no recorded region falls back to the whole module. That is the file
 * having grown past what the snapshot saw, and the module’s own crossings are
 * the widest honest answer.
 */
export function blocksAround(
  coverage: TestCoverageView,
  first: number,
  end: number,
  range: LineRange,
): readonly number[] {
  return [...blocksAroundAny(coverage, first, end, [range])];
}

/** {@link blocksAround} of every range together, each region once. */
export function blocksAroundAny(coverage: TestCoverageView, first: number, end: number, ranges: readonly LineRange[]): ReadonlySet<number> {
  const found = new Set<number>();
  for (const range of ranges) {
    if (chargeRange(rowsOf(coverage), first, end, range, found)) continue;
    // Nothing recorded covers a line of it, so nothing about the module can be
    // ruled out from it. The module root, which every loader crossed, stands
    // for the regions with no line. No other range can add a region.
    for (let block = first; block < end; block += 1) {
      if (coverage.blockStart.at(block) !== NO_LINE) found.add(block);
    }
    break;
  }
  return found;
}

/**
 * The blocks a change to `line` charges, by {@link blocksAround}'s rule, among
 * the blocks of one module: what `variance covering` answers for a line, so it
 * names every case a selection over an edit to that line would run.
 *
 * None for a line no block with source holds. A selection widens such a line to
 * the module; an answer about the line has no region to give and says so.
 */
export function blocksChargedAt<Block extends RegionLines>(blocks: readonly Block[], line: number): readonly Block[] {
  if (!Number.isInteger(line) || line < 1) return [];
  const { rows, held } = layoutOfBlocks(blocks).chargeRange(line, line);
  return held ? [...rows].sort((left, right) => left - right).map((row) => blocks[row]!) : [];
}

/**
 * Of the blocks with source of one module that hold `line`, but for the
 * module's own: the innermost, in the order given, and the widest one that was
 * not entered.
 */
export function blocksRanOn<Block extends RanLines>(blocks: readonly Block[], line: number): { readonly innermost: readonly Block[]; readonly passed: Block | undefined } {
  const { innermost, passed } = layoutOfBlocks(blocks).ranOn(line);
  return { innermost: innermost.map((row) => blocks[row]!), passed: passed == null ? undefined : blocks[passed] };
}

function layoutOfBlocks(blocks: readonly RegionLines[]): NativeRegionLayoutHeld {
  let layout = layoutPerBlocks.get(blocks);
  if (layout === undefined) layoutPerBlocks.set(blocks, layout = regionLayout(blocks));
  return layout;
}

/** One layout per list of blocks, so a caller asking line by line lays them once. */
const layoutPerBlocks = new WeakMap<readonly RegionLines[], NativeRegionLayoutHeld>();

/** The lines of one module's regions, by row. */
export interface RegionSpans {
  /** The first line, or `NO_LINE` for a region the transform wrote without an origin. */
  start(row: number): number;
  end(row: number): number;
}

/**
 * What laying one module's regions reads of them, by row.
 */
export interface RegionRows extends RegionSpans {
  source(row: number): boolean;
  kind(row: number): string;
}

/** The snapshot's region columns, read as rows: one reader per snapshot, so a caller per range allocates nothing. */
export function rowsOf(coverage: TestCoverageView): RegionRows {
  let rows = rowsPerView.get(coverage);
  if (rows !== undefined) return rows;
  rows = {
    start: (row) => coverage.blockStart.at(row),
    end: (row) => coverage.blockEnd.at(row),
    source: (row) => coverage.blockSource.at(row) === 1,
    kind: (row) => BLOCK_KINDS[coverage.blockKind.at(row)]!,
  };
  rowsPerView.set(coverage, rows);
  return rows;
}

const rowsPerView = new WeakMap<TestCoverageView, RegionRows>();

/**
 * Add to `found` the rows among `first` to `end` a change to `line` charges, by
 * the rule {@link blocksAround} states. False, with only regions without source
 * added, when no region with source holds the line. `line` counts from one.
 */
export function chargeLine(rows: RegionRows, first: number, end: number, line: number, found: Set<number>): boolean {
  return chargeRange(rows, first, end, { start: line, end: line }, found);
}

/** Add to `found` what each line of `range` charges, up to the first line no region with source holds, and false then. */
function chargeRange(rows: RegionRows, first: number, end: number, range: LineRange, found: Set<number>): boolean {
  const charged = layoutOf(rows, first, end).chargeRange(range.start, range.end);
  for (const row of charged.rows) found.add(first + row);
  return charged.held;
}

/** The regions from `first` to `end`, laid once per reader and module. */
function layoutOf(rows: RegionRows, first: number, end: number): NativeRegionLayoutHeld {
  if (first === end) return regionLayout([]);
  let modules = layoutPerModule.get(rows);
  if (modules === undefined) layoutPerModule.set(rows, modules = new Map());
  let layout = modules.get(first);
  if (layout !== undefined) return layout;
  const regions: RegionLines[] = [];
  for (let row = first; row < end; row += 1) {
    regions.push({ kind: rows.kind(row), startLine: rows.start(row), endLine: rows.end(row), source: rows.source(row) });
  }
  layout = regionLayout(regions);
  modules.set(first, layout);
  return layout;
}

/** By the module's first row, which a module without regions shares with the next: that one is not kept. */
const layoutPerModule = new WeakMap<RegionRows, Map<number, NativeRegionLayoutHeld>>();
