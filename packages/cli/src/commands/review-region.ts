// compass: variance-authority/runtime/attention
/**
 * One changed region as a review names it: how a case reached it, what kind of
 * edit wrote it, and how many cases ran the lines that changed.
 *
 * A function a case entered is not a function whose changed lines ran: a test
 * can call `cap` and take the branch the change left alone. So the count a
 * reviewer acts on is the cases that entered the function and that `variance
 * covering --line` names for a changed line in it, and the count of cases that
 * entered the function stays beside it. A function's first and last lines also
 * name the cases of the block around it, which never called the function, so
 * only cases that entered it are counted.
 *
 * The kind of edit is read from the diff's own text. A region every line of
 * words of which the change wrote is new, unless those lines are text the diff
 * removed somewhere, which makes it moved. Anything else is modified.
 */

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { append } from '@variance-authority/core/append';
import { coveringChange, distancesToSources, unheldLines, type CoveringRegion } from '@variance-authority/sense/covering';
import { coveringTestsInFile, NO_LINE, type ExecutionBlock, type ExecutionIndex, type SourceTestRange } from '@variance-authority/sense/execution';
import { hunksOf, placeInTexts, type FileReading, type LineRange, type Placement } from '@variance-authority/sense/change';
import { caseHeard } from '@variance-authority/sense/case-said';
import type { Relations } from '@variance-authority/core/relate';
import { codeUnitOrder as order } from '@variance-authority/core/segment';
import { placedRecord } from './covering-placed.js';
import { TEXT_GONE } from './covering-stale.js';
import { unrunOf } from './covering-frame.js';
import { readExecutionFor } from './execution-input.js';
import { rowsCut } from './record-rows-text.js';
import { caseOrder } from './review-json.js';
import type { Reach, ReviewRegion } from './review.js';
import { namedList, TOP_LEVEL } from './review-scope.js';
import type { IndexNames } from './source-graph.js';

/** The test files near a changed module, and those whose distance to it was not measured. */
export interface Bearings {
  readonly near: ReadonlySet<string>;
  readonly unmeasured: ReadonlySet<string>;
}

/** What kind of edit wrote a region, and where moved text came from. */
export interface Edit {
  readonly edit: ReviewRegion['edit'];
  readonly movedFrom?: string;
}

/** A moved region holds this many lines of words at least: one line alone is too common to say where it came from. */
const MOVED_LINES = 2;

const WORDS = /[\p{L}\p{N}]/u;

/** The text a diff removed, and which files each removed line of words left. */
export interface Removed {
  /**
   * Per file, one trimmed line of words per removed line, with `\0` where
   * removed text stops: at a line kept or written, unless it holds no word.
   * A file the diff removed no words from has no entry.
   */
  readonly texts: ReadonlyMap<string, string>;
  /** The files each removed line left, in code-unit order, so a region is looked for only where its first line went. */
  readonly holders: ReadonlyMap<string, readonly string[]>;
}

/** What a diff did to one file, as the new side numbers its lines. */
export interface NewSide {
  /** The lines it wrote. */
  readonly written: readonly LineRange[];
  /** Where it removed text and wrote none in its place: the line that now stands there. */
  readonly cut: readonly number[];
}

/**
 * What `diff` did to each file it holds hunks of. A hunk's body says which
 * lines it wrote and not its header: git's config can join two hunks over the
 * lines between them.
 */
export function newSideOf(diff: string): ReadonlyMap<string, NewSide> {
  return new Map([...hunksOf(diff)].map(([file, hunks]) => {
    // How far the hunks above moved the new side from the old one.
    let moved = 0;
    const written: { start: number; end: number }[] = [];
    const cut: number[] = [];
    for (const { at, count, lines } of hunks) {
      // A hunk that holds no old line stands after the line it names.
      let line = at + moved + (count === 0 ? 1 : 0);
      let removing = false;
      for (const text of lines) {
        if (text.startsWith('\\')) continue;
        if (text.startsWith('-')) {
          moved -= 1;
          removing = true;
          continue;
        }
        if (text.startsWith('+')) {
          const last = written.at(-1);
          if (last?.end === line - 1) last.end = line;
          else written.push({ start: line, end: line });
          moved += 1;
        } else if (removing) cut.push(line);
        removing = false;
        line += 1;
      }
      if (removing) cut.push(line);
    }
    return [file, { written, cut }];
  }));
}

/** A line no row holds, lines counting from 1: the file is asked about, and no region meets it. */
const NO_ROW: readonly LineRange[] = [{ start: 0, end: 0 }];

/**
 * The lines of the working tree the change wrote, in the record's names.
 *
 * They are the new side of the diff from the base, taken as a record's lines
 * are placed, forward and with no context: git can settle a moved function the
 * other way round otherwise, and the one left alone would read as written.
 *
 * Text only removed left nothing to cover, so it is not asked about. A file
 * with only that is asked about at {@link NO_ROW}, and one the diff shows no
 * hunk of, whole. A file the edit reading proved changes nothing that runs is
 * not asked about, and neither is a file no longer in the tree.
 */
export function inTreeLines(
  files: Iterable<string>,
  sides: ReadonlyMap<string, NewSide>,
  root: string,
  readings: ReadonlyMap<string, FileReading>,
): ReadonlyMap<string, readonly LineRange[]> {
  const kept = new Map<string, readonly LineRange[]>();
  for (const file of files) {
    if (readings.get(file)?.verdict === 'none' || !existsSync(resolve(root, file))) continue;
    const written = sides.get(file)?.written;
    kept.set(file, written?.length === 0 ? NO_ROW : written ?? []);
  }
  return kept;
}

/**
 * The text `diff` removed, read once for every region the review labels.
 * `based` is each file's text at the base: a diff with no context does not show
 * whether the lines kept between two hunks hold words, and with no text they do.
 */
export function removedText(diff: string, based: ReadonlyMap<string, string> = new Map()): Removed {
  const texts = new Map<string, string>();
  const holders = new Map<string, string[]>();
  for (const [file, hunks] of hunksOf(diff)) {
    const held: string[] = [];
    const stop = (): void => {
      if (held.at(-1) !== '\0') held.push('\0');
    };
    const before = based.get(file)?.split(/\r?\n/);
    let next = 1;
    for (const hunk of hunks) {
      // A hunk that removes nothing stands after the line it names.
      const start = hunk.count === 0 ? hunk.at + 1 : hunk.at;
      if (held.length === 0 || before === undefined || before.slice(next - 1, start - 1).some((line) => WORDS.test(line))) stop();
      next = start + hunk.count;
      for (const line of hunk.lines) {
        if (line.startsWith('-')) {
          const text = line.slice(1).trim();
          if (WORDS.test(text)) held.push(text);
        } else if (!line.startsWith('\\') && WORDS.test(line)) stop();
      }
    }
    if (!held.some((text) => text !== '\0')) continue;
    texts.set(file, `\n${held.join('\n')}\n`);
    for (const text of new Set(held)) if (text !== '\0') append(holders, text, file);
  }
  for (const files of holders.values()) files.sort(order);
  return { texts, holders };
}

/**
 * What kind of edit wrote `region`, from the tree's `lines` and the diff's
 * removed text. With no tree text, every line of the span counts as words.
 */
export function editOf(
  region: { readonly startLine: number; readonly endLine: number },
  ranges: readonly LineRange[],
  lines: readonly string[] | undefined,
  file: string,
  removed: Removed,
): Edit {
  const written = (line: number): boolean => ranges.some((range) => range.start <= line && line <= range.end);
  const span = Array.from({ length: Math.max(region.endLine - region.startLine + 1, 0) }, (_, at) => region.startLine + at);
  const worded = lines === undefined ? [] : span.filter((line) => WORDS.test(lines[line - 1] ?? ''));
  const counted = worded.length === 0 ? span : worded;
  if (span.length === 0 || !counted.every(written)) return { edit: 'modified' };
  if (worded.length < MOVED_LINES) return { edit: 'new' };
  const texts = worded.map((line) => lines![line - 1]!.trim());
  const holders = removed.holders.get(texts[0]!) ?? [];
  const needle = `\n${texts.join('\n')}\n`;
  const from = [file, ...holders.filter((path) => path !== file)]
    .find((path) => holders.includes(path) && removed.texts.get(path)?.includes(needle) === true);
  return from === undefined ? { edit: 'new' } : { edit: 'moved', movedFrom: from };
}

/**
 * Each changed region of one file as a review names it. `ran` is the file's
 * covering ranges, `coveringTestsInFile`'s answer over the review's recording:
 * the cases charged with each line, the reading `variance covering --line`
 * gives, read in one pass. `unsure` is what {@link placedIn} says of the file.
 */
export function regionsOf(
  regions: readonly CoveringRegion[],
  bearings: Bearings | undefined,
  ranges: readonly LineRange[],
  lines: readonly string[] | undefined,
  file: string,
  removed: Removed,
  ran: readonly SourceTestRange[],
  unsure: Unsure = new Map(),
): ReviewRegion[] {
  return regions.map((region) => {
    const called = region.tests.filter((test) => test.loaded !== true);
    const reach: Reach = called.some((test) => bearings?.near.has(test.file) === true)
      ? 'near'
      : called.some((test) => bearings === undefined || bearings.unmeasured.has(test.file))
        ? 'unplaced'
        : unrunOf(region) ?? 'far';
    const entered = new Set(called.map((test) => test.id));
    const changedLines = new Set<string>();
    for (const range of ranges) {
      const first = Math.max(range.start, region.startLine);
      const last = Math.min(range.end, region.endLine);
      if (first > last) continue;
      for (const covering of ran) {
        if (covering.endLine < first || covering.startLine > last) continue;
        for (const test of covering.tests) if (entered.has(test.id)) changedLines.add(test.id);
      }
    }
    const partUnplaced = (called.length > 0 || unrunOf(region) === 'loaded') && (region.kind === 'module' || region.kind === 'function')
      && [...unsure].some(([part, lines]) => part.kind !== 'function' && part.name === region.name && lines.some((line) => region.startLine <= line && line <= region.endLine));
    return {
      kind: region.kind, name: region.name,
      startLine: region.startLine, endLine: region.endLine,
      reach,
      ...editOf(region, ranges, lines, file, removed),
      ...(partUnplaced ? { partUnplaced: true as const } : {}),
      cases: called.length,
      changedLineCases: changedLines.size,
      tests: [...new Set(called.map((test) => test.file))].sort(order),
      called: called
        .map((test) => ({ id: test.id, file: test.file, name: test.name, ...caseHeard(test) }))
        .sort(caseOrder),
    };
  });
}

/**
 * For each changed module, the test files one import away from it or declaring
 * it: the tests a reviewer expects to exercise it. Measured by the file graph
 * over what each test executed, not by where the files sit. A test the graph
 * does not hold, such as one written after the source index was published, is
 * kept apart, so a region only it covered is not called far.
 */
export async function nearTests(
  coverageFile: string,
  files: readonly string[],
  relations: Relations,
): Promise<ReadonlyMap<string, Bearings>> {
  const bearings = new Map<string, Bearings>();
  const placed = await distancesToSources(coverageFile, files.map((file) => ({ file })), { relations });
  for (const { audience: { file }, distances } of placed) {
    const tests = (kept: (bearing: string) => boolean): ReadonlySet<string> =>
      new Set(distances.filter((distance) => kept(distance.bearing)).map((distance) => distance.test));
    bearings.set(file, {
      near: tests((bearing) => bearing === 'direct' || bearing === 'precondition'),
      unmeasured: tests((bearing) => bearing === 'unmeasured'),
    });
  }
  return bearings;
}

/** One record's answer for a changed file: whether it holds a row for the file, and the file's changed regions. */
export interface RecordedRegions {
  readonly recorded: boolean;
  readonly regions: readonly ReviewRegion[];
  /** A suite read beside the named one ran the file as the tree holds it, so these regions say what the change did. */
  readonly ran?: true;
}

/** One record's cases for a change, and what places its lines in the tree. */
export interface PlacedCases {
  /** The case index as the record numbers it, with each drifted file whole. */
  readonly cases: ExecutionIndex;
  /** The tree's text of each changed file. */
  readonly texts: ReadonlyMap<string, string>;
  /** Where the recorded lines stand of each file the record ran as another text. */
  readonly drifted: ReadonlyMap<string, Placement>;
}

/** The tree's text of each of `files` it holds. */
export async function treeTexts(root: string, files: Iterable<string>): Promise<ReadonlyMap<string, string>> {
  const texts = new Map<string, string>();
  for (const file of files) {
    const text = await readFile(resolve(root, file), 'utf8').catch(() => undefined);
    if (text !== undefined) texts.set(file, text);
  }
  return texts;
}

/**
 * The cases `record` holds for `now`, the tree's changed lines. Which text each
 * file ran over is settled before the cases are read, so they are read once: a
 * file that ran as another text is asked for whole, since `now` does not number it.
 */
export async function placedCases(record: string, now: ReadonlyMap<string, readonly LineRange[]>, root: string): Promise<PlacedCases> {
  const texts = await treeTexts(root, now.keys());
  const drifted = new Map(texts.size === 0 ? [] : [...placeInTexts(record, root, texts)].filter(([, { frame }]) => frame !== 'recorded'));
  const { index: cases } = await readExecutionFor(record, new Map([...now].map(([file, ranges]) => [file, drifted.has(file) ? [] : ranges])));
  return { cases, texts, drifted };
}

/** One record's answer for a change. */
export interface RecordAnswer {
  readonly regions: ReadonlyMap<string, RecordedRegions>;
  /** The files holding a recorded region with no place in the tree, each with why. */
  readonly unplaced: ReadonlyMap<string, string>;
}

/**
 * Each changed file's regions as one record names them, at the tree's lines.
 * `now` is the tree's changed lines in the record's names, `record` the
 * coverage record whose tests the distances are measured for, and `read` its
 * {@link placedCases}.
 *
 * The record can be older than the change, and then its lines are not the
 * tree's: a line written above a function would read as written in whichever
 * function stood there. So its regions are placed first, by the placement
 * `variance covering` answers with ({@link placedRecord}).
 */
export async function recordedRegions(
  record: string,
  read: PlacedCases,
  now: ReadonlyMap<string, readonly LineRange[]>,
  relations: Relations,
  root: string,
  removed: Removed,
): Promise<RecordAnswer> {
  const { index, unplaced, unsure } = placedIn(read, now);
  const covered = coveringChange(index, now, { relations });
  const near = await nearTests(record, covered.filter((file) => file.recorded).map((file) => file.file), relations);
  const regions = new Map(covered.map((change): [string, RecordedRegions] => [change.file, {
    recorded: change.recorded,
    regions: regionsOf(change.regions.filter(({ startLine }) => startLine !== NO_LINE), near.get(change.file), now.get(change.file) ?? [], read.texts.get(change.file)?.split(/\r?\n/), change.file, removed, coveringTestsInFile(index, change.file), unsure.get(change.file)),
  }]));
  return { regions, unplaced };
}

/** Per recorded region, the lines the change wrote where it stood that are not known to be any region's now. */
type Unsure = ReadonlyMap<ExecutionBlock, readonly number[]>;

/**
 * The cases with the regions of each `drifted` file where they stand in the
 * tree, and what the change may have written of a region no line there is known
 * to be of: a function, or a part of one that no case ran, since its function
 * named alone would read as run throughout.
 */
function placedIn({ cases, drifted }: PlacedCases, now: ReadonlyMap<string, readonly LineRange[]>) {
  const unplaced = new Map<string, string>();
  const unsure = new Map<string, Unsure>();
  const modules = cases.modules.map((module) => {
    const placement = drifted.get(module.file);
    if (placement === undefined) return module;
    const placed = placedRecord(module, placement);
    if (placed.why === undefined) {
      unplaced.set(module.file, TEXT_GONE);
      return placed.module;
    }
    const written = now.get(module.file) ?? [];
    const over = new Map([...placed.unsureOf].flatMap(([block, held]) => {
      // One whose lines are known is named by them.
      if (placed.regions.get(block)?.lines !== undefined || (block.kind !== 'function' && (block.crossings.length > 0 || block.loaded === true))) return [];
      const lines = held.filter((line) => meets(line, written));
      return lines.length === 0 ? [] : [[block, lines] as const];
    }));
    unsure.set(module.file, over);
    const stands = placed.module.blocks.filter(({ kind, startLine }) => kind === 'function' && startLine !== NO_LINE);
    const outside = written.length === 0 || unheldLines(stands, written).flat().some(({ end }) => end !== NO_LINE);
    // One gone from where it stood can be what the change wrote outside every function that stands: moved there, or renamed.
    const gone = outside ? module.blocks.filter((block) => block.kind === 'function' && block.source && !placed.regions.has(block)) : [];
    const names = [...new Set([...over.keys(), ...gone].map(({ name }) => (name === '' ? TOP_LEVEL : name)))];
    if (names.length > 0) unplaced.set(module.file, `the change wrote what may be code of ${namedList(names)}, and ${placed.why}`);
    return placed.module;
  });
  return { index: { ...cases, modules }, unplaced, unsure };
}

/** Whether the change wrote `line`; `written` with no range is the whole file. */
function meets(line: number, written: readonly LineRange[]): boolean {
  return written.length === 0 || written.some(({ start, end }) => start <= line && line <= end);
}

/**
 * The files the record ran as the tree holds them: those whose rows were cut
 * from the text the source index names each by now, both git blob names
 * ({@link rowsCut}). A file it holds no module for, or the index holds no name
 * for, is not one, and neither is one whose rows' text is not known: `index`,
 * the case index read from the record, names no text of its own, and one a
 * landing wrote before the index followed its rows can stand at lines the
 * snapshot moved on from. A row that names no text — one landed before
 * landings named them, one the JVM agent wrote, one whose text the landing
 * could not name — is not one either.
 */
export function ranAsTree(coverageFile: string, files: readonly string[], index: ExecutionIndex, names: IndexNames): ReadonlySet<string> {
  if (files.length === 0) return new Set();
  const cut = rowsCut(coverageFile, files, index);
  // TODO: a JVM project's record always reads `before`, and `--fail-on-uncovered` refuses it, until the JVM agent names the text of each row it writes.
  return new Set(files.filter((file) => {
    const rows = cut.get(file);
    return rows !== undefined && !('unknown' in rows) && rows.blob !== undefined && rows.blob === names.get(file);
  }));
}
