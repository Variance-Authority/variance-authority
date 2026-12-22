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
 * written under it. Only a language the cut does not read keeps the edit's lines.
 */
export function placeRegions(
  module: ExecutionModule,
  placement: Pick<Placement, 'place' | 'recorded' | 'edit'>,
): ReadonlyMap<ExecutionBlock, PlacedRegion> {
  const placed = new Map<ExecutionBlock, PlacedRegion>(module.blocks.flatMap((block) => {
    const now = placement.place(block);
    return now === undefined ? [] : [[block, now] as const];
  }));
  const { recorded, edit } = placement;
  if (edit === undefined || ![...placed.values()].some(({ moved }) => moved)) return placed;
  const cut = sourceCut(edit.held, module.file, 'presence')?.rows;
  if (cut === undefined) {
    if (recorded === undefined || sourceCut(recorded, module.file, 'presence') === undefined) return placed;
    return new Map([...placed].map(([block, now]) => [block, now.moved && block.source && block.kind !== 'module' ? { moved: true } : now]));
  }

  const blocks = cut.flatMap(({ kind, name, path, source, startLine, endLine }): ExecutionBlock[] =>
    startLine === undefined || endLine === undefined ? [] : [{ kind, name, path, source, startLine, endLine, crossings: [] }]);
  const { pairs, unplaced } = matchedThrough(module, { file: module.file, blocks }, edit.hunks);
  const own = new Map(pairs);
  const unsure = new Set(unplaced.flatMap(({ rows }) => rows));
  for (const [block, { moved }] of placed) {
    if (!moved || !block.source) continue;
    const now = own.get(block);
    if (now !== undefined) placed.set(block, { lines: { startLine: now.startLine, endLine: now.endLine }, moved });
    else if (unsure.has(block)) placed.set(block, { moved });
    else placed.delete(block);
  }
  return placed;
}

/** `module` with its regions where {@link placeRegions} has them, in their recorded order. */
export function placedModule(module: ExecutionModule, placement: Pick<Placement, 'place' | 'recorded' | 'edit'>): ExecutionModule {
  const placed = placeRegions(module, placement);
  return { ...module, blocks: module.blocks.flatMap((block) => {
    const now = placed.get(block);
    return now?.lines === undefined ? [] : [{ ...block, startLine: now.lines.startLine, endLine: now.lines.endLine }];
  }) };
}
