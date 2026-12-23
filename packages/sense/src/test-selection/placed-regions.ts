// compass: variance-authority.reach
import { sourceCut } from './coverage-rows.js';
import { editLines } from './edit-lines.js';
import { alike, matchedThrough, type Paired } from './paired-regions.js';
import type { HeldLines, Hunk, Placement } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

/** Where a recorded region stands: no `lines` when the held text does not say which are its own. */
export interface PlacedRegion {
  readonly lines?: HeldLines;
  /** An edit touched it, or wrote lines it holds now. */
  readonly moved: boolean;
}

/**
 * Where each recorded region of `module` stands in the held text. One the edit
 * removed is absent; one whose own lines are not known has no `lines`, because
 * any given would credit its cases to code they never ran. A region an edit
 * touched stands where the text's own cut has the one it is paired with
 * ({@link matchedThrough}): one git hunk can join its last line and a function
 * written under it. So does one the edit only wrote against ({@link widened}). Where the cut reads no function, only the module's are known.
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
  if (edit === undefined || edit.hunks.length === 0) return placed;
  // A text the cut does not read pairs nothing, so no edited region's own lines are known.
  const cut = sourceCut(edit.held, module.file, 'presence')?.rows;
  const now = cut === undefined ? undefined : moduleOf(module.file, cut);
  const paired = now === undefined ? undefined : matchedThrough(module, now, edit.hunks);
  const own = new Map(paired?.pairs);
  const unsure = new Set(paired === undefined ? module.blocks : paired.unplaced.flatMap(({ rows }) => rows));
  for (const [block, { moved }] of placed) {
    if (!moved || !block.source || (paired === undefined && block.kind === 'module')) continue;
    const stands = own.get(block);
    if (stands !== undefined) placed.set(block, { lines: linesOf(stands), moved });
    else if (unsure.has(block)) placed.set(block, { moved });
    else placed.delete(block);
  }
  if (now !== undefined && paired !== undefined) widened(placed, now, paired, edit);
  return withinPlaced(module, placed);
}

const linesOf = ({ startLine, endLine }: HeldLines): HeldLines => ({ startLine, endLine });

/**
 * Gives each region of `placed` that kept its lines and is paired with none of
 * `now` the lines of the one there that reaches past it: a line written against
 * the first or last of a region that closes on no line of its own, such as the
 * rest of a body after an early return, is in it. It has no lines when the lines
 * added to it were not all written by the edit, or when two regions reach past it.
 */
function widened(placed: Map<ExecutionBlock, PlacedRegion>, now: ExecutionModule, { pairs, mismatched }: Paired, edit: { readonly held: string; readonly hunks: readonly Hunk[] }): void {
  const settled = new Set([...pairs, ...mismatched].flat());
  const free = new Map<string, ExecutionBlock[]>();
  for (const block of now.blocks) {
    if (!block.source || settled.has(block)) continue;
    const key = alike(block);
    const list = free.get(key);
    if (list === undefined) free.set(key, [block]);
    else list.push(block);
  }
  if (free.size === 0) return;
  const text = edit.held.split('\n');
  const { back } = editLines(edit.hunks);
  const written = (from: number, to: number): boolean => text.slice(from - 1, to).every((line, at) => line.trim() === '' || back(from + at) === undefined);
  for (const [block, { lines, moved }] of placed) {
    if (moved || lines === undefined || !block.source || settled.has(block)) continue;
    const past = (free.get(alike(block)) ?? []).filter(({ startLine, endLine }) => startLine <= lines.startLine && lines.endLine <= endLine);
    if (past.length === 0) continue;
    const [one] = past;
    const grown = past.length === 1 && written(one!.startLine, lines.startLine - 1) && written(lines.endLine + 1, one!.endLine);
    placed.set(block, grown ? { lines: linesOf(one!), moved: true } : { moved: true });
  }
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
