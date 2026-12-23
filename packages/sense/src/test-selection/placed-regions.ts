// compass: variance-authority.reach
import { sourceCut } from './coverage-rows.js';
import { matchedThrough } from './paired-regions.js';
import type { HeldLines, Placement } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

/** Where a recorded region stands: no `lines` when the held text does not say which are its own. */
export interface PlacedRegion {
  readonly lines?: HeldLines;
  /** An edit touched it. */
  readonly moved: boolean;
}

/**
 * Where each recorded region of `module` stands in the held text. One the edit
 * removed is absent; one whose own lines are not known has no `lines`, because
 * any given would credit its cases to code they never ran. A region an edit
 * touched stands where the text's own cut has the one it is paired with
 * ({@link matchedThrough}): one git hunk can join its last line and a function
 * written under it. Where the cut reads no function, only the module's are known.
 * One the edit left alone in a function that has no lines has none either: a
 * loop's text does not say whose it is, and a new function can hold the same.
 */
export function placeRegions(
  module: ExecutionModule,
  placement: Pick<Placement, 'place' | 'edit'>,
): ReadonlyMap<ExecutionBlock, PlacedRegion> {
  const placed = new Map<ExecutionBlock, PlacedRegion>(module.blocks.flatMap((block) => {
    const now = placement.place(block);
    return now === undefined ? [] : [[block, now] as const];
  }));
  const { edit } = placement;
  if (edit === undefined || ![...placed.values()].some(({ moved }) => moved)) return placed;
  // A text the cut does not read pairs nothing, so no edited region's own lines are known.
  const cut = sourceCut(edit.held, module.file, 'presence')?.rows;
  const paired = cut === undefined ? undefined : matchedThrough(module, moduleOf(module.file, cut), edit.hunks);
  const own = new Map(paired?.pairs);
  const unsure = new Set(paired === undefined ? module.blocks : paired.unplaced.flatMap(({ rows }) => rows));
  for (const [block, { moved }] of placed) {
    if (!moved || !block.source || (paired === undefined && block.kind === 'module')) continue;
    const now = own.get(block);
    if (now !== undefined) placed.set(block, { lines: { startLine: now.startLine, endLine: now.endLine }, moved });
    else if (unsure.has(block)) placed.set(block, { moved });
    else placed.delete(block);
  }
  return withinPlaced(module, placed);
}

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
