// compass: variance-authority.reach
import { sourceCut } from './coverage-rows.js';
import { editLines, type EditLines } from './edit-lines.js';
import { matchedThrough } from './paired-regions.js';
import type { HeldLines, Placement } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

/** Where a recorded region stands: no `lines` when the held text does not say which are its own. */
export interface PlacedRegion {
  readonly lines?: HeldLines;
  /** An edit touched it, or wrote lines it holds now. */
  readonly moved: boolean;
}

/** The recorded regions in the held text. */
export interface PlacedRegions {
  /** Where each stands; one the edit removed is absent. */
  readonly regions: ReadonlyMap<ExecutionBlock, PlacedRegion>;
  /** By region, the held lines where it stood that are not known to be any region's now. */
  readonly unsure: ReadonlyMap<ExecutionBlock, readonly number[]>;
}

/**
 * Where each recorded region of `module` stands in the held text. One the edit
 * removed is absent; one whose own lines are not known has no `lines`, because
 * any given would credit its cases to code they never ran. A region an edit
 * touched stands where the text's own cut has the one it is paired with
 * ({@link matchedThrough}): one git hunk can join its last line and a function
 * written under it. One the edit only wrote against has no lines when it took in
 * a line that was there before. Where the cut reads no function, only the module's are known.
 * One the edit left alone in a function that has no lines has none either: a
 * loop's text does not say whose it is, and a new function can hold the same.
 */
export function placeRegions(
  module: ExecutionModule,
  placement: Pick<Placement, 'place' | 'edit'>,
): PlacedRegions {
  const placed = new Map<ExecutionBlock, PlacedRegion>(module.blocks.flatMap((block) => {
    const now = placement.place(block);
    return now === undefined ? [] : [[block, now] as const];
  }));
  const { edit } = placement;
  if (edit === undefined || edit.hunks.length === 0) return { regions: placed, unsure: new Map() };
  // A text the cut does not read pairs nothing, so no edited region's own lines are known.
  const cut = sourceCut(edit.held, module.file, 'presence')?.rows;
  const now = cut === undefined ? undefined : moduleOf(module.file, cut);
  const paired = now === undefined ? undefined : matchedThrough(module, now, edit.hunks);
  const own = new Map(paired?.pairs);
  const text = edit.held.split('\n');
  const { back } = editLines(edit.hunks);
  const written = (from: number, to: number): boolean => text.slice(from - 1, to).every((line, at) => line.trim() === '' || back(from + at) === undefined);
  const unsure = new Set(paired === undefined ? module.blocks : paired.unplaced.flatMap(({ rows }) => rows));
  for (const [block, { lines, moved }] of placed) {
    if (!block.source || (paired === undefined && block.kind === 'module')) continue;
    const stands = own.get(block);
    if (!moved) {
      // Written against, not edited: a line that was there before was not this region's to run.
      const grown = stands !== undefined && (stands.startLine !== lines!.startLine || stands.endLine !== lines!.endLine);
      if (grown && written(stands.startLine, lines!.startLine - 1) && written(lines!.endLine + 1, stands.endLine)) placed.set(block, { lines: linesOf(stands), moved: true });
      else if (grown || (paired !== undefined && unsure.has(block))) placed.set(block, { moved: true });
      continue;
    }
    if (stands !== undefined) placed.set(block, { lines: linesOf(stands), moved });
    else if (unsure.has(block)) placed.set(block, { moved });
    else placed.delete(block);
  }
  const regions = withinPlaced(module, placed);
  return { regions, unsure: unsureIn(module, regions, placement.place, back) };
}

const linesOf = ({ startLine, endLine }: HeldLines): HeldLines => ({ startLine, endLine });

/**
 * The held lines each recorded region stood on that no region is known to have
 * now: one with no known lines, or none left, did, or a placed one was recorded
 * with them and no longer holds them. A line another placed region holds is that
 * one's, unless the record has it around this one.
 */
function unsureIn(
  module: ExecutionModule,
  regions: ReadonlyMap<ExecutionBlock, PlacedRegion>,
  place: Placement['place'],
  back: EditLines['back'],
): ReadonlyMap<ExecutionBlock, readonly number[]> {
  const holding = innermost(regions);
  return new Map(module.blocks.flatMap((block) => {
    const span = block.source && block.kind !== 'module' ? place(block)?.lines : undefined;
    const now = regions.get(block)?.lines;
    if (span === undefined || (now !== undefined && holds(now, span))) return [];
    const lines: number[] = [];
    for (let line = span.startLine; line <= span.endLine; line += 1) {
      const holder = holding.get(line);
      if (holder !== undefined && !holds(holder, block)) continue;
      if (now !== undefined && ((now.startLine <= line && line <= now.endLine) || back(line) === undefined)) continue;
      lines.push(line);
    }
    return lines.length === 0 ? [] : [[block, lines] as const];
  }));
}

/** The innermost recorded region that holds each held line. */
function innermost(regions: ReadonlyMap<ExecutionBlock, PlacedRegion>): ReadonlyMap<number, ExecutionBlock> {
  const size = ({ startLine, endLine }: HeldLines): number => endLine - startLine;
  const holding = new Map<number, ExecutionBlock>();
  const placed = [...regions].flatMap(([block, { lines }]) => (lines === undefined || !block.source ? [] : [{ block, lines }]));
  // Widest first, so one inside another is written over it.
  for (const { block, lines } of placed.sort((a, b) => size(b.lines) - size(a.lines) || size(b.block) - size(a.block))) {
    for (let line = lines.startLine; line <= lines.endLine; line += 1) holding.set(line, block);
  }
  return holding;
}

const holds = (outer: HeldLines, inner: HeldLines): boolean => outer.startLine <= inner.startLine && inner.endLine <= outer.endLine;

/**
 * `placed` with each region in a function that has no lines, or is gone, as that
 * function is, and with no lines for one standing outside its function: an edit
 * can carry a branch unchanged into another.
 */
function withinPlaced(module: ExecutionModule, placed: Map<ExecutionBlock, PlacedRegion>): ReadonlyMap<ExecutionBlock, PlacedRegion> {
  const functions = new Map<string, ExecutionBlock[]>();
  for (const block of module.blocks) {
    if (block.kind !== 'function' || !block.source) continue;
    const named = functions.get(block.name);
    if (named === undefined) functions.set(block.name, [block]);
    else named.push(block);
  }
  const depth = ({ name }: ExecutionBlock): number => name.split('/').length;
  // Outermost first, and a function before the branches in it, so what a function is given reaches all it holds.
  const outward = [...placed.keys()].filter((block) => block.source && block.kind !== 'module')
    .sort((a, b) => depth(a) - depth(b) || Number(b.kind === 'function') - Number(a.kind === 'function'));
  for (const block of outward) {
    const holder = block.kind === 'function' ? block.name.slice(0, Math.max(block.name.lastIndexOf('/'), 0)) : block.name;
    const around = functions.get(holder)?.find(({ startLine, endLine }) => startLine <= block.startLine && block.endLine <= endLine);
    if (around === undefined) continue;
    const [holds, own] = [placed.get(around)?.lines, placed.get(block)?.lines];
    if (holds !== undefined && (own === undefined || (holds.startLine <= own.startLine && own.endLine <= holds.endLine))) continue;
    if (placed.has(around)) placed.set(block, { moved: true });
    else placed.delete(block);
  }
  return placed;
}

/** A text's own cut as a module no case entered. */
function moduleOf(file: string, rows: NonNullable<ReturnType<typeof sourceCut>>['rows']): ExecutionModule {
  return { file, blocks: rows.flatMap(({ kind, name, path, source, startLine, endLine }): ExecutionBlock[] =>
    startLine === undefined || endLine === undefined ? [] : [{ kind, name, path, source, startLine, endLine, crossings: [] }]) };
}

/** `module` with its regions where {@link placeRegions} has them in `placed`, in their recorded order. */
export function placedModule(module: ExecutionModule, placed: ReadonlyMap<ExecutionBlock, PlacedRegion>): ExecutionModule {
  return { ...module, blocks: module.blocks.flatMap((block) => {
    const lines = placed.get(block)?.lines;
    return lines === undefined ? [] : [{ ...block, startLine: lines.startLine, endLine: lines.endLine }];
  }) };
}
