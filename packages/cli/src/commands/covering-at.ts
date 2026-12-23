// compass: variance-authority.reach
/**
 * `variance covering` asked about a line, a run of lines or a function of one
 * file: which cases entered it, which stopped before it, and the one state it
 * is painted as.
 *
 * The narrower question resolves each asked line or name to its place before
 * the command checks the texts that cases ran over.
 *
 * Which regions a place lands on is the record's reading in
 * `source-target.ts`, shared with selection's line rule. What this module adds
 * is the held text: each asked line is read off the regions as `placedRecord`
 * has them there, and the answer says which ones the record holds at no finer
 * grain than the file. Which asked lines no case is known to have run is decided
 * once, over these lines and the texts the cases ran over (`covering-lines.ts`).
 */

import {
  anyStopped,
  coveringTests,
  functionsUnder,
  lineGrain,
  marksLoadTime,
  overwrittenOn,
  ranWhileLoading,
  regionsUnder,
  stateOf,
  stoppedBefore,
  type CoveringOptions,
  type CoveringTest,
  type ExecutionBlock,
  type ExecutionIndex,
  type ExecutionModule,
  type ExecutionTest,
  type RangeState,
  type SourceTestTarget,
} from '@variance-authority/sense/execution';
import { regionAddresses } from '@variance-authority/sense/cases';
import { askCoverageFile, isTestCoverageFile } from '@variance-authority/sense/coverage';
import {
  coveringChange,
  testFilesLoadingFromView,
  type CoveringChangeOptions,
} from '@variance-authority/sense/covering';
import type { HeldLines, Placement } from '@variance-authority/sense/change';
import { meetsLeftOut, type LeftOutLines } from '@variance-authority/sense/grow-area';
import type { Relations } from '@variance-authority/core/relate';
import { OperatorError } from '../exit.js';
import type { CoveringAt } from '../covering-args.js';
import type { Narrowing } from './covering-reach.js';
import { outermostReachOf } from './covering-frame.js';
import { relationsFor } from './source-graph.js';
import type { Covering, CoveringTarget } from './covering.js';
import type { AskedLines } from './covering-lines.js';
import { blockKey, placedRecord, type PlacedRecord } from './covering-placed.js';
import { unplacedIn, whyUnplaced, within } from './covering-unplaced.js';
import type { Graph } from './gap-selection.js';

/** What the command already read before the question narrowed past the file. */
export interface ReadForTarget {
  readonly index: ExecutionIndex;
  /** Under `--where`, the index before it narrowed the cases. */
  readonly before?: ExecutionIndex;
  readonly module: ExecutionModule;
  readonly from: string;
  readonly placement?: Placement;
  readonly near: Narrowing;
  /** The module's loaders, shared with the whole-file reading. */
  readonly loaders: ReturnType<typeof loadersOf>;
  /** The file's functions a comment leaves out of the recording, by their lines in the record's text. */
  readonly leftOut: LeftOutLines['functions'];
}

/**
 * The answer and the lines it reads for `--line` or `--function`, or undefined
 * when the question named neither.
 *
 * @param reach Handed the cases the question reached before `--where`
 * narrowed them, when it narrowed them.
 */
export async function coveringAt(
  request: CoveringAt,
  read: ReadForTarget,
  reach?: (tests: readonly ExecutionTest[]) => void,
): Promise<{ readonly answer: Covering; readonly lines: AskedLines } | undefined> {
  const { index, before, module, from, placement, near, leftOut } = read;
  const file = request.file;
  const placed = placement === undefined ? undefined : placedRecord(module, placement);
  let target: SourceTestTarget;
  let asked: CoveringTarget;
  let grain: Pick<Covering, 'grain' | 'fileGrain' | 'outside'> = {};
  let onRecord: readonly RecordedLine[];
  let unplaced: readonly number[] = [];
  let unsure: readonly number[] = [];
  if (request.line !== undefined || request.lines !== undefined) {
    const held = request.lines ?? { startLine: request.line!, endLine: request.line! };
    const lines = recordedLines(held, module, placement, placed);
    asked = request.lines === undefined ? { line: held.startLine } : { lines: held };
    unsure = lines.unsure;
    const unknown = unsureLines(file, unsure);
    if (lines.lines.length === 0) {
      // No asked line is in a recorded region: each is new, or has none to be covered, and saying which is the answer.
      // No line is placed, so the case index is asked of none of them.
      const answer: Covering = {
        file,
        target: asked,
        tests: [],
        ...(lines.outside.length === 0 ? {} : { outside: runsOfLines(lines.outside) }),
        ...(placement === undefined ? {} : { frame: placement.frame }),
        from,
        ...countOf(near, 0, 0),
      };
      return { answer, lines: { placed: [], unplaced: lines.unplaced, ...unknown } };
    }
    target = request.lines === undefined ? { file, line: lines.lines[0]!.held } : { file, lines: lines.lines.map((line) => line.held) };
    onRecord = lines.lines;
    unplaced = lines.unplaced;
    const whole = lines.fileGrain.length === lines.lines.length;
    grain = {
      ...(whole ? { grain: 'file' as const } : {}),
      ...(whole || lines.fileGrain.length === 0 ? {} : { fileGrain: runsOfLines(lines.fileGrain) }),
      ...(lines.outside.length === 0 ? {} : { outside: runsOfLines(lines.outside) }),
    };
  } else if (request.function !== undefined) {
    const named = request.function;
    if (functionsUnder(module.blocks, named).length === 0) throw noFunction(file, named, module);
    target = { file, function: named };
    asked = { function: named };
    onRecord = functionLines(module, named, placement, placed);
    if (placement?.frame === 'mapped' && placed !== undefined) {
      const asks = functionsUnder(module.blocks, named);
      unsure = unplacedIn(module, placed.regions, placement, (block) => asks.some((one) => within(block, one)));
    }
  } else {
    return undefined;
  }

  // A line is one of the held text, so it is read off the placed regions; a name is the record's own.
  const byLine = !('function' in target);
  const every = before ?? index;
  const inPlace = placed?.within(every) ?? every;
  const loading = await read.loaders(target, byLine ? placed?.module.blocks : undefined);
  const inHeld = placed?.reading(loading) ?? loading;
  const graph = byLine ? inHeld : loading;
  const [asking, cases] = byLine ? [before === undefined ? inPlace : placed?.within(index) ?? index, inPlace] : [index, every];
  const unknown = overwrittenOn(cases, target, graph);
  // Each placed line is read on its own: a call into one of its regions outranks a flag there, whatever the rest of the target holds.
  const line = (held: number): SourceTestTarget => ({ file, line: held });
  const lines: AskedLines = {
    placed: onRecord.map(({ held }) => ({
      held,
      called: () => coveringTests(inPlace, line(held), inHeld).length > 0,
      flagged: () => overwrittenOn(inPlace, line(held), inHeld) !== undefined,
    })),
    unplaced,
    ...unsureLines(file, unsure),
  };
  const found = coveringTests(asking, target, graph);
  const kept = near.whole ? found : found.filter(near.keep);
  const reached = before === undefined ? kept : coveringTests(cases, target, graph).filter(near.keep);
  if (before !== undefined) reach?.(reached);
  const stopped = stoppedBefore(cases, target, graph);
  // Parts are read over every case, so whether any case entered the function is asked before `--at-distance` narrows them.
  const entered = (): boolean => (before === undefined ? found : coveringTests(cases, target, graph)).length > 0;
  // Under a stale frame no recorded line is a place in the held text, so no part of the function is one either.
  const unrun = 'function' in asked && placement?.frame !== 'stale' && (entered() || unknown !== undefined)
    ? unrunParts(every, module, asked.function, { ...graph, leftOut: new Map([[file, leftOut]]) }, placed)
    : [];
  const unseen = meetsLeftOut(leftOut, onRecord.map(({ recorded }) => ({ startLine: recorded, endLine: recorded }))).includes(true);
  // Only a mapped frame tells an edit apart from none: a recorded one holds no edit, and under a stale one no line is placed.
  const moved = 'function' in asked && placement?.frame === 'mapped' &&
    functionsUnder(module.blocks, asked.function).some((block) => placement.place(block)?.moved !== false);
  const answer: Covering = {
    file,
    target: asked,
    tests: kept,
    ...(stopped === undefined ? {} : { stopped }),
    ...(unrun.length === 0 ? {} : { unrun }),
    ...(moved ? { moved: true as const } : {}),
    ...stateFor(reached, ranWhileLoading(cases, target, graph), stopped, unknown?.tests, unseen),
    ...grain,
    ...(placement === undefined ? {} : { frame: placement.frame }),
    from,
    ...countOf(near, kept.length, found.length),
  };
  return { answer, lines };
}

/**
 * A part of an asked function no case ran: a branch no case took, or a
 * function inside it no case called. Lines are the held text's.
 */
export interface UnrunPart {
  readonly kind: string;
  /** Absent for a part of the asked scope's own body, as a branch of it; present for a function nested in it. */
  readonly name?: string;
  readonly startLine: number;
  readonly endLine: number;
  /** `hole` when a case that could have reached it stopped, `unwalked` when every one finished; absent when the record cannot tell. */
  readonly state?: RangeState;
  /** An edit since the recording touched the part; its lines are the ones it spans now. */
  readonly moved?: true;
}

/**
 * The outermost recorded regions under the scope that no case called, read
 * with the review's `outermostReachOf`. A part inside one no case
 * called is not a second finding.
 */
function unrunParts(
  index: ExecutionIndex,
  module: ExecutionModule,
  scope: string,
  graph: Pick<CoveringChangeOptions, 'relations' | 'leftOut'>,
  record: PlacedRecord | undefined,
): readonly UnrunPart[] {
  const spans = functionsUnder(module.blocks, scope).map((block) => ({ start: block.startLine, end: block.endLine }));
  const regions = regionsUnder(coveringChange(index, new Map([[module.file, spans]]), graph)[0]?.regions ?? [], scope);
  // Two regions recorded on one line share a kind, a name and lines, so each is joined by the address the record names it by.
  const placed = record === undefined ? undefined : new Map(regionAddresses(module.blocks).map(([address, block]) => [address, record.regions.get(block)]));
  const parts: UnrunPart[] = [];
  for (const { region, reach } of outermostReachOf(regions)) {
    // A part a case ran in another text, or one a comment leaves out of the recording, is not one no case ran.
    if (reach === 'entered' || reach === 'loaded' || reach === 'overwritten' || reach === 'left-out') continue;
    const where = placed === undefined ? { lines: region, moved: false } : placed.get(region.address!);
    // A part whose own lines are not known is said in the answer's `unknown` lines, and one an edit removed has none.
    if (where?.lines === undefined) continue;
    parts.push({
      kind: region.kind,
      ...(region.name === scope ? {} : { name: region.name }),
      startLine: where.lines.startLine,
      endLine: where.lines.endLine,
      ...(reach === 'unknown' ? {} : { state: reach }),
      ...(where.moved ? { moved: true as const } : {}),
    });
  }
  return parts;
}

/** What the question named, as an answer says it: `line 7`, `lines 7-20`, `function Ledger`. */
export function targetText(target: CoveringTarget): string {
  if ('line' in target) return `line ${target.line}`;
  if ('lines' in target) return `lines ${target.lines.startLine}-${target.lines.endLine}`;
  return `function ${target.function}`;
}

/** Runs of lines as an answer lists them: `10, 18-20`. */
export function runsText(runs: readonly HeldLines[]): string {
  return runs.map((run) => (run.startLine === run.endLine ? `${run.startLine}` : `${run.startLine}-${run.endLine}`)).join(', ');
}

/** An asked line a recorded region holds: where it stands in the held text, and the recorded line it is placed at. */
interface RecordedLine {
  readonly held: number;
  readonly recorded: number;
}

/** The asked lines, sorted by what the record holds them at. */
interface ReadLines {
  /** Every asked line a placed region holds. */
  readonly lines: readonly RecordedLine[];
  /** In the held text: the lines of {@link ReadLines.lines} whose edit charges the module's own region. */
  readonly fileGrain: readonly number[];
  /** In the held text: the recorded lines no region holds. */
  readonly outside: readonly number[];
  /** In the held text: the lines the record has no place for. */
  readonly unplaced: readonly number[];
  /** In the held text: the lines left of a region whose own lines are not known, so no case is credited there. */
  readonly unsure: readonly number[];
}

/** The lines whose run is not known, as {@link AskedLines} holds them; nothing when there are none. */
function unsureLines(file: string, lines: readonly number[]): Pick<AskedLines, 'unsure'> {
  return lines.length === 0 ? {} : { unsure: { lines: runsOfLines(lines), why: whyUnplaced(file) } };
}

/**
 * Each held line the record has a place for, read at the grain the placed regions
 * hold it. A line written since the recording has no place there, and
 * a line no region holds — a blank, an import, a type — has nothing to answer.
 */
function recordedLines(held: HeldLines, module: ExecutionModule, placement: Placement | undefined, placed: PlacedRecord | undefined): ReadLines {
  const lines: RecordedLine[] = [];
  const fileGrain: number[] = [];
  const outside: number[] = [];
  const unplaced: number[] = [];
  const unsure: number[] = [];
  const lost = new Set(placement?.frame === 'mapped' && placed !== undefined ? unplacedIn(module, placed.regions, placement) : []);
  for (let at = held.startLine; at <= held.endLine; at += 1) {
    const line = placement === undefined ? at : placement.recordedLine(at);
    if (line === undefined) {
      unplaced.push(at);
      continue;
    }
    if (lost.has(at)) {
      unsure.push(at);
      continue;
    }
    const grain = lineGrain((placed?.module ?? module).blocks, at);
    if (grain === undefined) {
      outside.push(at);
      continue;
    }
    lines.push({ held: at, recorded: line });
    if (grain === 'file') fileGrain.push(at);
  }
  return { lines, fileGrain, outside, unplaced, unsure };
}

/**
 * The lines of a function, as asked: each held line of its recorded extent
 * that the record places in a recorded region, ascending. A function is named,
 * not numbered, so a line written inside it is not asked: `moved` says it.
 */
function functionLines(module: ExecutionModule, named: string, placement: Placement | undefined, placed: PlacedRecord | undefined): readonly RecordedLine[] {
  const held = new Set<number>();
  for (const block of functionsUnder(module.blocks, named)) {
    const where = placed === undefined ? block : placed.regions.get(block)?.lines;
    for (let line = where?.startLine ?? 1; where !== undefined && line <= where.endLine; line += 1) held.add(line);
  }
  return [...held].sort((left, right) => left - right).flatMap((line) => {
    const recorded = placement === undefined ? line : placement.recordedLine(line);
    return recorded === undefined || lineGrain((placed?.module ?? module).blocks, line) === undefined ? [] : [{ held: line, recorded }];
  });
}

/** A name no recorded function has, and no recorded function is under. The ones it ends are first: a method asked for by its bare name. */
export function noFunction(file: string, named: string, module: ExecutionModule): OperatorError {
  const functions = module.blocks
    .filter((block) => block.source && block.kind === 'function')
    .map((block) => block.name);
  const ends = (name: string) => name.endsWith(`/${named}`);
  const listed = [...functions.filter(ends), ...functions.filter((name) => !ends(name))];
  return new OperatorError(
    `\`${named}\` is not a recorded function or scope of \`${file}\`. ` +
      (functions.length === 0 ? 'That file has no recorded functions at all.' : `It has ${listed.join(', ')}.`) +
      ' A declaration that is no function, as a constant or a type, holds no region of its own; ask about its ' +
      'lines with `--line <a>-<b>`.',
  );
}

/** Ascending line numbers as the runs they make. */
export function runsOfLines(lines: readonly number[]): readonly HeldLines[] {
  const runs: HeldLines[] = [];
  for (const line of lines) {
    const last = runs.at(-1);
    if (last !== undefined && last.endLine === line - 1) runs[runs.length - 1] = { startLine: last.startLine, endLine: line };
    else runs.push({ startLine: line, endLine: line });
  }
  return runs;
}

/**
 * The state of one place, from the cases that entered it, whether it ran while
 * its module evaluated, the cases that stopped, and the cases whose run of it is
 * not known, before `--where`. A place a comment leaves code of out of the
 * recording (`leftOut`) never reads as one case's alone.
 */
function stateFor(
  tests: readonly CoveringTest[],
  loaded: boolean,
  stopped: readonly ExecutionTest[] | undefined,
  overwritten: readonly ExecutionTest[] | undefined,
  leftOut: boolean,
): Pick<Covering, 'state'> {
  const state = stateOf({
    tests,
    ...(loaded ? { loaded: true as const } : {}),
    ...(stopped === undefined ? {} : { stopped }),
    ...(overwritten === undefined ? {} : { overwritten }),
    ...(leftOut ? { leftOut: true as const } : {}),
  });
  return state === undefined ? {} : { state };
}

/** The narrowing's own report, when there was a narrowing. */
export function countOf(
  near: Narrowing,
  kept: number,
  of: number,
): Pick<Covering, 'narrowed'> {
  return near.whole ? {} : { narrowed: { kept, of, notes: near.notes } };
}

/**
 * The loaders of a module, read only when the record marks load time on the region asked about (or any, asked
 * about none), or a case stopped: the case index credits no case with a load. The coverage rows at `from` name the
 * test files whose run loaded it; where they name none, the graph's importers stand in. The graph alone says who
 * mocked it and which stopped case could have reached it.
 */
export function loadersOf(
  index: ExecutionIndex,
  file: string,
  graph: Graph,
  from: string,
): (target?: SourceTestTarget, blocks?: readonly ExecutionBlock[]) => Promise<Pick<CoveringOptions, 'relations' | 'loadedBy' | 'loadedIn'>> {
  const module = index.modules.find((candidate) => candidate.file === file);
  let recorded: ReturnType<typeof recordedLoaders> | null;
  // `blocks` are the regions a target's lines are read off, when they are not the recorded ones.
  return async (target, blocks) => {
    const loads = module !== undefined && marksLoadTime(blocks ?? module.blocks, target);
    if (!loads && !anyStopped(index)) return {};
    if (loads && recorded === undefined) recorded = recordedLoaders(from, module) ?? null;
    return { relations: await graph(), ...(loads ? recorded : undefined) };
  };
}

/**
 * The test files the coverage rows at `from` say loaded `module`, and each of
 * its regions that ran while it evaluated. None from a file that is no
 * coverage record, a journey file handed in by `--execution`: the graph alone
 * names the loaders there. A record that opens and then fails to read throws.
 */
function recordedLoaders(from: string, module: ExecutionModule): Pick<CoveringOptions, 'loadedBy' | 'loadedIn'> | undefined {
  if (!isTestCoverageFile(from)) return undefined;
  return askCoverageFile(from, (coverage) => {
    const loadedBy = testFilesLoadingFromView(coverage, module.file);
    const regions = new Map(module.blocks.filter((block) => block.loaded === true)
      .map((block) => [blockKey(block), testFilesLoadingFromView(coverage, module.file, block)] as const));
    return { ...(loadedBy.length === 0 ? {} : { loadedBy }), loadedIn: (block) => regions.get(blockKey(block)) ?? [] };
  });
}

/** The file graph of the checkout, which names who imports what and who mocked it. */
export function fileGraph(root: string): Promise<Relations> {
  return relationsFor(root, ['.'], [], []);
}
