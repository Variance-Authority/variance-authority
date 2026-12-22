// compass: variance-authority.reach
/**
 * The question `variance covering` asks of the per-case index: which cases a
 * change since a commit reached, or which ran a line, a run of lines or a
 * function of one file, and, for a file the index holds no region of, which
 * test files hold it as a precondition, or why the record says nothing of it.
 *
 * The index is read once per question, through the reader the command hands
 * in, so `--cases`, `--where` and `--read` narrow it in one place.
 */

import { coveringChange } from '@variance-authority/sense/covering';
import { coveringTestsInFile, innermostAt, type CoveringOptions, type ExecutionBlock, type ExecutionIndex, type ExecutionTest } from '@variance-authority/sense/execution';
import { keepsCases } from '@variance-authority/sense/cases';
import { placeRegions, type HeldLines, type LineRange, type Placement } from '@variance-authority/sense/change';
import type { LeftOutLines, RecordOfRows } from '@variance-authority/sense/grow-area';
import { existedAt, existingAt } from '@variance-authority/sense/checkout-path';
import { testFileEntered } from '@variance-authority/sense/journeys';
import { OperatorError } from '../exit.js';
import type { CoveringAt, CoveringQuestion } from '../covering-args.js';
import { readExecutionFor } from './execution-input.js';
import { identities, nearbyWitnesses } from './covering-reach.js';
import { addedSince, testFile, unloadedFile, unreadCommit, unreadPreconditions } from './covering-unloaded.js';
import { heldAsPrecondition } from './held-as-precondition.js';
import { listedIn } from './covering-where.js';
import { carriedLines, leftOutFunctions } from './left-out.js';
import { staleAnswer } from './covering-stale.js';
import { framedBy, regionKey, statedRanges, type placementFor, type CoveringRange } from './covering-frame.js';
import { changeSince, stated, stoodOn, withCommits } from './covering-since.js';
import { coveringAt, countOf, loadersOf } from './covering-at.js';
import type { AskedLines } from './covering-lines.js';
import type { RanQuestion } from './covering-ran.js';
import type { Graph } from './gap-selection.js';
import type { Covering, StatedChange } from './covering.js';

/**
 * @param record The record the question reads, and the commit it was made at when it says.
 * @param held The asked text, how it is framed, and where a precondition's
 * test files that ran another text of it, and the asked lines, are handed.
 * @param reach Handed the cases the question reached before `--where`
 * narrowed them, read off the same graph, when it narrowed them.
 */
export async function ask(
  request: CoveringQuestion,
  readIndex: IndexReader,
  graph: Graph,
  record: AskedRecord,
  held: AskedText,
  reach?: (tests: readonly ExecutionTest[]) => void,
): Promise<Covering> {
  const { from, at } = record;
  const rows = rowsOf(record);

  if (request.since !== undefined) {
    // The snapshot's commit is the coordinate of what was recorded beside it,
    // and of nothing else: a journey file handed in by path names no commit, and
    // diffing it from the snapshot's would land its hunks on another text.
    const changed = await changeSince(request.listed, request.since, request.root, at);
    const { index, before } = await readIndex(from, changed);
    // The graph carries the mocks: a case whose file mocked the changed module
    // is not listed under it, whatever it crossed there.
    const every = recordedChange({ index, ...(before === undefined ? {} : { before }) }, changed, await graph(), { root: request.root, ...record }, reach);
    // Asked from the cases' side, the answer is the change they stood on, each file with the commits that changed it.
    const stood = request.cases === undefined ? { changed: every } : stoodOn(every, changed);
    return {
      since: request.since,
      ...stood,
      ...(request.cases === undefined ? {} : { changed: await withCommits(request.listed, request.root, stood.changed!) }),
      ...(at === undefined ? {} : { at }),
      from,
    };
  }

  const file = request.file;
  const { index, files, before, recorded } = await readIndex(from, new Map([[file, []]]));
  const module = index.modules.find((candidate) => candidate.file === file);
  if (module === undefined) {
    // A test file is recorded by its cases, read before `--cases`, `--where` and `--read` narrowed them.
    const declared = new Set(recorded.filter((test) => test.file === file).map((test) => test.name)).size;
    if (declared > 0) throw testFile(file, declared, testFileEntered(from, request.root, file));
    const { text } = held;
    const holding = heldAsPrecondition(from, [file], text === undefined ? undefined : new Map([[file, text]]));
    const loaded = holding?.of.get(file);
    // The record holds every test file's preconditions; `--cases`, `--where` and `--read` ask about the cases left in the index.
    const asked = request.cases === undefined && request.where === undefined && request.read === undefined
      ? undefined
      : new Set(index.tests.map((test) => test.file));
    if (loaded !== undefined) {
      const preconditionOf = asked === undefined ? loaded : loaded.filter((test) => asked.has(test));
      // No line of it is recorded, so nothing is framed; which text each test file holding it ran is the freshness's.
      if (holding !== undefined) held.ranOther(holding.ranOther);
      const unheld = text === undefined ? { unheld: true as const } : {};
      return { file, preconditionOf, held: holding?.loaded.has(file) === true ? 'loaded' : 'declared', among: asked?.size ?? holding?.tests ?? 0, ...unheld, from };
    }
    // An index with no coverage beside it, as a foreign tool writes, holds no preconditions to read.
    if (holding === undefined && keepsCases(from)) throw unreadPreconditions(file, from);
    // Git says whether the commit the record was made at held the file: a
    // record older than the file is not a run that never loaded it.
    if (at !== undefined) {
      const then = existedAt(request.root, at, file);
      if (then === false) throw addedSince(file, from, at);
      if (then !== true) throw unreadCommit(file, from, at, then.unread);
    }
    throw unloadedFile(file, from, files.length);
  }

  const near = await nearbyWitnesses(request as CoveringAt);
  const framed = await held.placing();
  const placement = framed === undefined || 'unheld' in framed ? undefined : framed;
  const unheld = framed !== undefined && 'unheld' in framed ? { unheld: true as const } : {};
  const frame = placement === undefined ? unheld : framedBy(placement);
  if (placement?.frame === 'stale' && request.function === undefined) {
    return staleAnswer(request as CoveringAt, { index, ...(before === undefined ? {} : { before }), from, near, graph, placement }, held.entered, reach);
  }

  const leftOut = leftOutFunctions(request.root, [file], rows).get(file) ?? [];
  const loaders = loadersOf(before ?? index, file, graph, from);
  const narrower = await coveringAt(request as CoveringAt, { index, ...(before === undefined ? {} : { before }), module, from, ...(placement === undefined ? {} : { placement }), near, loaders, leftOut }, reach);
  if (narrower !== undefined) held.lines(narrower.lines);
  if (narrower?.lines.unplaced.length === 0) return { ...narrower.answer, ...unheld };

  let loading: Awaited<ReturnType<typeof loaders>>;
  try {
    loading = await loaders();
  } catch (error) {
    if (narrower === undefined || !(error instanceof OperatorError)) throw error;
    held.lines({ ...narrower.lines, unread: error.message });
    return { ...narrower.answer, ...unheld };
  }
  // Each range is read and stated over the cases before `--where`, then lists only the cases it kept.
  const found = coveringTestsInFile(before ?? index, file, loading);
  const listed = before === undefined ? undefined : new Set(index.tests.map((test) => test.id));
  const listing = (ranges: readonly CoveringRange[]): readonly CoveringRange[] => listed === undefined
    ? ranges
    : ranges.map((range) => ({ ...range, tests: range.tests.filter((test) => listed.has(test.id)) }));
  // An unplaced line can be held by the text a case only loaded.
  held.entered(listing(found).flatMap((range) => range.tests),
    before === undefined ? undefined : { index: before, tests: found.flatMap((range) => range.tests) });
  if (narrower !== undefined) return { ...narrower.answer, ...unheld };
  if (before !== undefined) reach?.(listedIn({ tests: found.flatMap((range) => range.tests).filter(near.keep) }));
  // The narrowing is read inside the fold, so a range boundary still marks where the claim changes.
  const kept = near.whole ? loading : { ...loading, keep: near.keep };
  const ranges = placement?.frame === 'mapped'
    ? placedRanges(before ?? index, file, kept, placement, leftOut)
    : statedRanges(near.whole ? found : coveringTestsInFile(before ?? index, file, kept), leftOut);
  const named = listing(found).flatMap((range) => range.tests);
  return {
    file: file,
    ranges: listing(ranges),
    ...frame,
    from,
    ...countOf(near, identities(named.filter(near.keep)), identities(named)),
  };
}

/**
 * The ranges of an edited file where they stand now, each with its state. The
 * regions are placed first and the ranges read from them, since a range can
 * span two functions and only a region has a place of its own
 * ({@link placeRegions}).
 * What an edit removed whole has nowhere in the held text to paint it.
 */
function placedRanges(
  index: ExecutionIndex,
  file: string,
  options: CoveringOptions,
  placement: Placement,
  leftOut: LeftOutLines['functions'],
): readonly CoveringRange[] {
  // `ask` answers a file the index does not hold before it asks for ranges.
  const module = index.modules.find((one) => one.file === file)!;
  const placed = placeRegions(module, placement);
  const recordedAs = new Map<string, ExecutionBlock[]>();
  const blocks = module.blocks.flatMap((block) => {
    const lines = placed.get(block)?.lines;
    if (lines === undefined) return [];
    const now = { ...block, startLine: lines.startLine, endLine: lines.endLine };
    recordedAs.set(regionKey(now), [...(recordedAs.get(regionKey(now)) ?? []), block]);
    return [now];
  });
  const { loadedIn } = options;
  const ranges = coveringTestsInFile(
    { ...index, modules: index.modules.map((one) => (one === module ? { ...module, blocks } : one)) },
    file,
    { ...options, ...(loadedIn === undefined ? {} : { loadedIn: (block) => (recordedAs.get(regionKey(block)) ?? []).flatMap(loadedIn) }) },
  );
  /** The recorded regions a line of the held text lies in, innermost only. */
  const heldIn = (line: number) => innermostAt(blocks, line).flatMap((block) => recordedAs.get(regionKey(block)) ?? []);
  const touched = ({ startLine, endLine }: HeldLines): boolean => {
    let last = placement.recordedLine(startLine - 1);
    for (let line = startLine; line <= endLine + 1; line += 1) {
      const recorded = placement.recordedLine(line);
      if (recorded === undefined && line <= endLine) return true;
      // Lines an edit removed at the range's edge are its own where they lay in the region it lies in.
      if (last !== undefined && recorded !== undefined && recorded > last + 1) {
        if (line > startLine && line <= endLine) return true;
        const own = heldIn(line === startLine ? startLine : endLine);
        for (let gone = last + 1; gone < recorded; gone += 1) {
          if (innermostAt(module.blocks, gone).some((block) => own.includes(block))) return true;
        }
      }
      last = recorded;
    }
    return false;
  };
  return statedRanges(ranges, carriedLines(leftOut, placement.place)).map((range) => (touched(range) ? { ...range, moved: true } : range));
}

/**
 * Every region of the record over `changed`, each stated over the cases
 * before `--where` and carrying its address, and each file the record's commit
 * did not hold marked absent at that commit.
 *
 * @param indexes The index the answer lists, and under `--where` the one
 * before it narrowed the cases.
 * @param reach Handed the cases the change reached before `--where`, when it narrowed them.
 */
export function recordedChange(
  indexes: { readonly index: ExecutionIndex; readonly before?: ExecutionIndex },
  changed: ReadonlyMap<string, readonly LineRange[]>,
  relations: Awaited<ReturnType<Graph>>,
  record: AskedRecord & { readonly root: string },
  reach?: (tests: readonly ExecutionTest[]) => void,
): readonly StatedChange[] {
  const { index, before } = indexes;
  const { root, from, at } = record;
  const known = new Set(index.modules.map((module) => module.file));
  const options = { relations, leftOut: leftOutFunctions(root, [...changed.keys()].filter((file) => known.has(file)), rowsOf(record)) };
  const answer = coveringChange(index, changed, options);
  // Both readings land on the same blocks in the same order: `--where` narrows the cases, never the regions.
  const reached = before === undefined ? answer : coveringChange(before, changed, options);
  if (before !== undefined) reach?.(listedIn({ changed: reached }));
  // A path is the file: one the record's commit did not hold is not held, and that is no statement about the run.
  const unrecorded = answer.filter((file) => !file.recorded && file.cases.length === 0).map((file) => file.file);
  const held = at === undefined ? undefined : existingAt(root, at, unrecorded);
  if (held !== undefined && 'unread' in held) throw unreadCommit(unrecorded[0]!, from, at!, held.unread);
  const absent = held === undefined ? new Set<string>() : new Set(unrecorded.filter((path) => !held.has(path)));
  return answer.map((file, place) => ({
    ...file,
    ...(absent.has(file.file) ? { absentAt: at! } : {}),
    regions: file.regions.map((region, of) => stated(region, reached[place]!.regions[of]!)),
  }));
}

/** The record a question reads: its case index, and the commit and the snapshot that name the text its rows were cut from. */
export interface AskedRecord {
  readonly from: string;
  readonly at: string | undefined;
  readonly snapshot?: string;
}

function rowsOf({ at, snapshot }: AskedRecord): RecordOfRows {
  return { ...(at === undefined ? {} : { cut: at }), ...(snapshot === undefined ? {} : { snapshot }) };
}

/** The asked text of a question about one file, read once: absent when none is held. */
export interface AskedText {
  readonly text: string | undefined;
  /** How the record's lines are placed in `text`, read when first asked for. */
  readonly placing: () => ReturnType<typeof placementFor>;
  readonly ranOther: (other: ReadonlyMap<string, readonly string[]>) => void;
  /** Handed the lines a question about a line, a run of lines or a function asks, as the case index reads them. */
  readonly lines: (asked: AskedLines) => void;
  /** Handed the cases that entered the file, as `--where` kept them, when the answer folded the whole file to read them. */
  readonly entered: (tests: readonly ExecutionTest[], unfiltered?: RanQuestion['unfiltered']) => void;
}

/** {@link readIndex}, every case the record holds, and under `--where` the index before it narrowed the cases. */
export type IndexReader = (
  from: string,
  changed: ReadonlyMap<string, readonly LineRange[]>,
) => Promise<{ readonly index: ExecutionIndex; readonly files: readonly string[]; readonly recorded: readonly ExecutionTest[]; readonly before?: ExecutionIndex }>;

/**
 * The index, read for the files a question is about.
 *
 * A missing file is refused rather than answered empty: an empty list here
 * reads as *no test covers this line*, which is the sentence that gets a test
 * deleted.
 */
export async function readIndex(
  from: string,
  changed: ReadonlyMap<string, readonly LineRange[]>,
): Promise<{ readonly index: ExecutionIndex; readonly files: readonly string[] }> {
  try {
    return await readExecutionFor(from, changed);
  } catch (error) {
    throw new OperatorError(
      `no readable per-case execution index at \`${from}\` (${
        error instanceof Error ? error.message : String(error)
      }). Every run wrapped in \`withTestSelection\` writes one beside its coverage file; ` +
        'a run whose test files ran in a page writes none, and knows which files a test covered but not which case.',
    );
  }
}
