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

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { append } from '@variance-authority/core/append';
import { coveringChange, distancesToSources, type CoveringRegion } from '@variance-authority/sense/covering';
import { coveringTestsInFile, type ExecutionBlock, type ExecutionIndex, type ExecutionModule, type SourceTestRange } from '@variance-authority/sense/execution';
import { hunksByFile, hunksOf, placedModule, placeInTexts, placeRegions, type LineRange, type Placement } from '@variance-authority/sense/change';
import { caseHeard } from '@variance-authority/sense/case-said';
import { recordedCommit } from '@variance-authority/sense/coverage';
import type { Relations } from '@variance-authority/core/relate';
import { codeUnitOrder as order } from '@variance-authority/core/segment';
import { unplacedIn, within } from './covering-unplaced.js';
import { unrunOf } from './covering-frame.js';
import { readExecutionFor } from './execution-input.js';
import { leftOutFunctions } from './left-out.js';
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

/**
 * The lines `diff` wrote in each file it holds hunks of, as the new side
 * numbers them. A hunk's body says which they are and not its header: git's
 * config can join two hunks over the lines between them.
 */
export function writtenLines(diff: string): ReadonlyMap<string, readonly LineRange[]> {
  const bodies = hunksOf(diff);
  return new Map([...hunksByFile(diff)].map(([file, hunks]) => [file, hunks.flatMap(({ newStart }, at) => {
    const written: { start: number; end: number }[] = [];
    let line = newStart;
    for (const text of bodies.get(file)![at]!.lines) {
      if (text.startsWith('-') || text.startsWith('\\')) continue;
      const last = written.at(-1);
      if (text.startsWith('+') && last?.end === line - 1) last.end = line;
      else if (text.startsWith('+')) written.push({ start: line, end: line });
      line += 1;
    }
    return written;
  })]));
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
 * gives, read in one pass. `parted` is where the regions of
 * {@link unrunPartsLost} stand.
 */
export function regionsOf(
  regions: readonly CoveringRegion[],
  bearings: Bearings | undefined,
  ranges: readonly LineRange[],
  lines: readonly string[] | undefined,
  file: string,
  removed: Removed,
  ran: readonly SourceTestRange[],
  parted: readonly Parted[] = [],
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
    return {
      kind: region.kind, name: region.name,
      startLine: region.startLine, endLine: region.endLine,
      reach,
      ...editOf(region, ranges, lines, file, removed),
      ...(parted.some((one) => one.kind === region.kind && one.name === region.name && one.startLine === region.startLine && one.endLine === region.endLine) ? { partUnplaced: true as const } : {}),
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
 * {@link placedCases}. `based` is each file's text at the base, so a function
 * already gone there is not laid to the change.
 *
 * The record can be older than the change, and then its lines are not the
 * tree's: a line written above a function would read as written in whichever
 * function stood there. So its regions are placed first, by the placement
 * `covering --function` answers with ({@link placeRegions}).
 */
export async function recordedRegions(
  record: string,
  read: PlacedCases,
  now: ReadonlyMap<string, readonly LineRange[]>,
  relations: Relations,
  root: string,
  removed: Removed,
  based?: ReadonlyMap<string, string>,
): Promise<RecordAnswer> {
  const { cases, texts } = read;
  const at = await recordedCommit(record);
  const known = new Set(cases.modules.map((module) => module.file));
  const recorded = leftOutFunctions(root, [...now.keys()].filter((file) => known.has(file)), { snapshot: record, ...(at === undefined ? {} : { cut: at }) });
  const { index, leftOut, unplaced, parted } = placedIn(record, read, now, recorded, root, based);
  const covered = coveringChange(index, now, { relations, leftOut });
  const near = await nearTests(record, covered.filter((file) => file.recorded).map((file) => file.file), relations);
  const regions = new Map(covered.map((change): [string, RecordedRegions] => [change.file, {
    recorded: change.recorded,
    regions: regionsOf(change.regions, near.get(change.file), now.get(change.file) ?? [], texts.get(change.file)?.split(/\r?\n/), change.file, removed, coveringTestsInFile(index, change.file), parted.get(change.file)),
  }]));
  return { regions, unplaced };
}

/**
 * The cases with the regions of each `drifted` file put where they stand in the
 * tree, less those no lines there are known for, and what comments left out of
 * them, `recorded`, where it stands there.
 */
function placedIn(record: string, { cases, drifted }: PlacedCases, now: ReadonlyMap<string, readonly LineRange[]>, recorded: LeftOut, root: string, based?: ReadonlyMap<string, string>) {
  const unplaced = new Map<string, string>();
  const parted = new Map<string, readonly Parted[]>();
  if (drifted.size === 0) return { index: cases, leftOut: recorded, unplaced, parted };
  const leftOut = new Map(recorded);

  const known = new Set(cases.modules.map(({ file }) => file));
  for (const [file, { frame, at }] of drifted) {
    if (frame !== 'mapped' && known.has(file)) {
      const made = at === undefined ? '' : ` (the record was made at \`${at.slice(0, 12)}\`: fetch that commit if this clone lacks it)`;
      unplaced.set(file, `the text the record's lines are numbered in could not be found${made}, so none of the regions recorded there is named`);
    }
  }
  const placings = new Map(cases.modules.flatMap((module) => {
    const placement = drifted.get(module.file);
    return placement === undefined ? [] : [[module, placeRegions(module, placement)] as const];
  }));
  const gone = goneSince(placings, drifted, record, root, based);
  const modules = cases.modules.map((module) => {
    const placement = drifted.get(module.file);
    if (placement === undefined) return module;
    const placed = new Map(placings.get(module));
    const { stand, edited } = placedLeftOut(recorded.get(module.file) ?? [], placement);
    // The present cut leaves these out too, so an edited one has no place there, which is not to say it is gone.
    const unseen = new Map(module.blocks.filter((block) => block.crossings.length === 0
      && edited.some(({ held: [first, last] }) => first <= block.startLine && block.endLine <= last)).map((block) => [block, { moved: true }]));
    const written = now.get(module.file) ?? [];
    const known = [...placed].flatMap(([block, { lines }]) => block.source && !unseen.has(block) && lines !== undefined ? [lines] : []);
    const around = edited.filter(({ near }) => standsInside(near, known));
    leftOut.set(module.file, [...stand, ...around.map(({ near }): [number, number] => [near.startLine, near.endLine])]);
    const unsaid = edited.some((one) => !around.includes(one) && meets(one.near, written)
      && ![...unseen.keys()].some((block) => one.held[0] <= block.startLine && block.endLine <= one.held[1]));
    const parts = unrunPartsLost(module, placed, placement, written, (block) => !unseen.has(block));
    parted.set(module.file, parts.map((block) => ({ kind: block.kind, name: block.name, ...placed.get(block)!.lines! })));
    const notes = [
      editedNote(lostFunctions(new Map([...placed].filter(([block]) => !unseen.has(block))), placement, written)),
      partNote(parts),
      leftOutNote(lostFunctions(unseen, placement, written), unsaid),
      goneNote((gone.get(module) ?? []).filter((block) => !unseen.has(block))),
    ].filter((note) => note !== undefined);
    for (const [block, unknown] of unseen) placed.set(block, unknown);
    if (notes.length > 0 && !unplaced.has(module.file)) unplaced.set(module.file, notes.join('; '));
    return placedModule(module, placed);
  });
  return { index: { ...cases, modules }, leftOut, unplaced, parted };
}

type LeftOut = ReturnType<typeof leftOutFunctions>;

/**
 * The functions a comment left out, at the lines each stands on now, apart from
 * those an edit reached. An edited one is given its recorded lines, `held`, and
 * where it stands roughly, `near`: the diff alone does not say where it ends,
 * and a function written against it would read as left out too.
 */
function placedLeftOut(functions: readonly (readonly [number, number])[], placement: Placement) {
  const stand: (readonly [number, number])[] = [];
  const edited: { readonly held: readonly [number, number]; readonly near: Lines }[] = [];
  for (const [startLine, endLine] of functions) {
    const now = placement.place({ startLine, endLine });
    if (now?.moved === true) edited.push({ held: [startLine, endLine], near: now.lines });
    else if (now !== undefined) stand.push([now.lines.startLine, now.lines.endLine]);
  }
  return { stand, edited };
}

type Lines = Pick<ExecutionBlock, 'startLine' | 'endLine'>;

/** A region of {@link unrunPartsLost}, at the lines it stands on now. */
type Parted = Lines & Pick<ExecutionBlock, 'kind' | 'name'>;

/** Whether a region of `known` holds `near` and none lies in it, so calling `near` left out marks what holds it and no neighbour. */
function standsInside(near: Lines, known: readonly Lines[]): boolean {
  return known.some((one) => one.startLine <= near.startLine && near.endLine <= one.endLine)
    && !known.some((one) => near.startLine <= one.startLine && one.endLine <= near.endLine);
}

/** Whether the change wrote a line of `near`; `written` with no range is the whole file. */
function meets(near: Lines, written: readonly LineRange[]): boolean {
  return written.length === 0 || written.some(({ start, end }) => start <= near.endLine && end >= near.startLine);
}

/** What is said of {@link lostFunctions}: that an edit met where each stood, not that it was edited, since another function moved past it does the same. */
function editedNote(lost: readonly string[]): string | undefined {
  if (lost.length === 0) return undefined;
  const one = lost.length === 1;
  return `an edit reached the lines where the record saw ${namedList(lost)}, and which lines are ${one ? 'its' : 'their'} own now is not known, so ${one ? 'it is' : 'they are'} not named`;
}

/**
 * The functions of `module` that a case entered, and its top level when it
 * loaded, that stand in the tree, holding a part the record names no case for
 * whose lines the change wrote and the tree does not say: named alone, each
 * would read as run throughout.
 */
function unrunPartsLost(module: ExecutionModule, placed: ReturnType<typeof placeRegions>, placement: Placement, written: readonly LineRange[], counts: (block: ExecutionBlock) => boolean): readonly ExecutionBlock[] {
  const holders = module.blocks.filter(({ kind, source }) => kind === 'module' || (kind === 'function' && source));
  return [...new Set(module.blocks.flatMap((block) => {
    if (holders.includes(block) || block.crossings.length > 0 || block.loaded === true || placed.get(block)?.lines !== undefined || !counts(block)) return [];
    const holder = holders.filter((one) => within(block, one))
      .reduce<ExecutionBlock | undefined>((inner, one) => (inner === undefined || inner.kind === 'module' || (one.kind !== 'module' && within(one, inner)) ? one : inner), undefined);
    if (holder === undefined || (holder.crossings.length === 0 && holder.loaded !== true) || placed.get(holder)?.lines === undefined) return [];
    const lines = unplacedIn(module, placed, placement, (one) => one === block);
    return lines.some((line) => meets({ startLine: line, endLine: line }, written)) ? [holder] : [];
  }))];
}

/** What is said of {@link unrunPartsLost}. */
function partNote(holders: readonly ExecutionBlock[]): string | undefined {
  if (holders.length === 0) return undefined;
  return `an edit reached a part of ${namedList([...new Set(holders.map(({ kind, name }) => (kind === 'module' ? TOP_LEVEL : name)))])} no case in the record is known to have run, and which lines are that part's now is not known`;
}

/**
 * What is said of the functions a comment left out of the recording and an edit
 * reached. A record made with the comment there holds no name for one: `unnamed`.
 */
function leftOutNote(names: readonly string[], unnamed: boolean): string | undefined {
  if (names.length === 0 && !unnamed) return undefined;
  const which = [...(names.length === 0 ? [] : [namedList(names)]), ...(unnamed ? ['code the record has no name for'] : [])].join(' and ');
  return `a comment left ${which} out of the recording and an edit reached ${names.length > 1 || (unnamed && names.length > 0) ? 'them' : 'it'}, so what ran there is not known`;
}

/**
 * The recorded functions of each module the tree has no place for in `placed`,
 * less those the text the change started from, in `based`, had none for either:
 * what the base had lost is not the change's. A base that is the text the
 * record ran over, in `drifted`, had lost nothing, and is not placed.
 */
function goneSince(placed: ReadonlyMap<ExecutionModule, ReturnType<typeof placeRegions>>, drifted: ReadonlyMap<string, Placement>, record: string, root: string, based: ReadonlyMap<string, string> = new Map()) {
  const lost = new Map([...placed].flatMap(([module, now]) => {
    const blocks = module.blocks.filter((block) => block.kind === 'function' && block.source && !now.has(block));
    return blocks.length === 0 ? [] : [[module, blocks] as const];
  }));
  const texts = new Map([...lost.keys()].flatMap(({ file }) => {
    const text = based.get(file);
    return text === undefined || text === drifted.get(file)?.recorded ? [] : [[file, text] as const];
  }));
  const before = texts.size === 0 ? undefined : placeInTexts(record, root, texts);
  return new Map([...lost].map(([module, blocks]) => {
    const placement = before?.get(module.file);
    const stood = placement === undefined ? undefined : placeRegions(module, placement);
    return [module, blocks.filter((block) => stood?.has(block) !== false)] as const;
  }));
}

/**
 * What is said of the functions {@link goneSince} finds, less those in another
 * said here. Whether each was deleted, renamed or moved is not known, so
 * neither is whether an edit touched it.
 */
function goneNote(blocks: readonly ExecutionBlock[]): string | undefined {
  const lost = new Set(blocks.map(({ name }) => name));
  const gone = [...lost].filter((name) => !lost.has(name.slice(0, Math.max(name.lastIndexOf('/'), 0))));
  return gone.length === 0 ? undefined : `the record holds ${namedList(gone)}, which can no longer be found where it saw ${gone.length === 1 ? 'it' : 'them'}`;
}

/**
 * The recorded functions the change wrote where they stood, and whose own lines
 * the tree does not say, by name. Where one stands is still known roughly, so one edited only
 * before the change is not listed.
 */
function lostFunctions(placed: ReturnType<typeof placeRegions>, placement: Placement, written: readonly LineRange[]): readonly string[] {
  return [...new Set([...placed].flatMap(([block, { lines }]) => {
    const near = lines === undefined && block.kind === 'function' ? placement.place(block)?.lines : undefined;
    return near !== undefined && meets(near, written) ? [block.name] : [];
  }))];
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
