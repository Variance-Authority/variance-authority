// compass: variance-authority.reach
import { matchedThrough } from './case-motion.js';
import { sourceCut } from './coverage-rows.js';
import type { HeldLines, Placement } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

/**
 * Where each recorded region of `module` stands in the held text, by the
 * region; one whose every line an edit removed is absent.
 *
 * A region an edit touched stands where the held text's own cut has it. The
 * edit alone cannot say: git joins a rewritten last line and a function
 * written under it into one hunk, so {@link Placement.place} gives the region
 * the new function's lines too. One the held text has no more, or whose text
 * does not parse, stands at the lines that replaced it. The text is cut only
 * when an edit touched a region.
 */
export function placeRegions(
  module: ExecutionModule,
  placement: Pick<Placement, 'place' | 'hunks' | 'held'>,
): ReadonlyMap<ExecutionBlock, { readonly lines: HeldLines; readonly moved: boolean }> {
  const placed = new Map(module.blocks.flatMap((block) => {
    const now = placement.place(block);
    return now === undefined ? [] : [[block, now] as const];
  }));
  const { held, hunks } = placement;
  if (held === undefined || hunks === undefined || ![...placed.values()].some(({ moved }) => moved)) return placed;
  const tree = (sourceCut(held, module.file, 'presence')?.rows ?? []).flatMap(({ kind, name, path, source, startLine, endLine }) =>
    startLine === undefined || endLine === undefined ? [] : [{ kind, name, path, source, startLine, endLine, crossings: [] }]);
  for (const [block, { startLine, endLine }] of matchedThrough(module, { file: module.file, blocks: tree }, hunks).pairs) {
    if (placed.get(block)?.moved === true) placed.set(block, { lines: { startLine, endLine }, moved: true });
  }
  return placed;
}

/** `module` with its regions where {@link placeRegions} has them, in their recorded order. */
export function placedModule(module: ExecutionModule, placement: Pick<Placement, 'place' | 'hunks' | 'held'>): ExecutionModule {
  const placed = placeRegions(module, placement);
  return { ...module, blocks: module.blocks.flatMap((block) => {
    const now = placed.get(block);
    return now === undefined ? [] : [{ ...block, startLine: now.lines.startLine, endLine: now.lines.endLine }];
  }) };
}
