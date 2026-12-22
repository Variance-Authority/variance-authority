// compass: variance-authority.reach
import { leafOf } from './case-motion.js';
import { sourceCut } from './coverage-rows.js';
import type { HeldLines, Placement } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

/**
 * Where each recorded region of `module` stands in the held text, by the
 * region. One the edit removed is absent, and one that may still be there, at
 * lines not known to be its own, has no `lines`.
 *
 * A region an edit touched stands where the held text's own cut has it. The
 * edit alone cannot say: git joins a rewritten last line and a function
 * written under it into one hunk, so {@link Placement.place} gives the region
 * the new function's lines too. Where the held text has several candidates for
 * a region ({@link standing}), or does not parse, none is given: its cases
 * would be credited to code they never ran. Only in a language the cut does
 * not read does a region keep the edit's lines. The text is cut only when an
 * edit touched a region.
 */
export function placeRegions(
  module: ExecutionModule,
  placement: Pick<Placement, 'place' | 'recorded' | 'held'>,
): ReadonlyMap<ExecutionBlock, PlacedRegion> {
  const placed = new Map<ExecutionBlock, { readonly lines: HeldLines; readonly moved: boolean }>(module.blocks.flatMap((block) => {
    const now = placement.place(block);
    return now === undefined ? [] : [[block, now] as const];
  }));
  const { recorded, held } = placement;
  if (held === undefined || ![...placed.values()].some(({ moved }) => moved)) return placed;
  const cut = sourceCut(held, module.file, 'presence')?.rows;
  if (cut === undefined) {
    if (recorded === undefined || sourceCut(recorded, module.file, 'presence') === undefined) return placed;
    return new Map([...placed].map(([block, now]) => [block, now.moved && block.source && block.kind !== 'module' ? { moved: true } : now]));
  }

  const stands = new Map<ExecutionBlock, PlacedRegion>(placed);
  const alike = new Map<string, Alike>();
  const group = (region: Pick<ExecutionBlock, 'kind' | 'name' | 'path'>): Alike => {
    // A function with no name is numbered by its turn in the text (`anon#0`), and one written above it takes the number.
    const key = `${region.kind}\0${region.name.replace(/#\d+/g, '')}\0${leafOf(region.path)}`;
    const found = alike.get(key) ?? { recorded: [], held: [] };
    alike.set(key, found);
    return found;
  };
  for (const { kind, name, path, source, startLine, endLine } of cut) {
    if (source && startLine !== undefined && endLine !== undefined) group({ kind, name, path }).held.push({ startLine, endLine });
  }
  for (const [block, { lines, moved }] of placed) {
    if (!block.source) continue;
    const kept = [block.startLine, block.endLine].every((line) => placement.place({ startLine: line, endLine: line })?.moved === false);
    group(block).recorded.push({ block, lines, moved, kept });
  }
  for (const regions of alike.values()) {
    const own = standing(regions);
    const unsure = regions.held.length > own.size;
    for (const { block, moved } of regions.recorded) {
      if (!moved) continue;
      const lines = own.get(block);
      if (lines === undefined && !unsure) stands.delete(block);
      else stands.set(block, { ...(lines === undefined ? {} : { lines }), moved: true });
    }
  }
  return stands;
}

/** Where a recorded region stands: no `lines` when the held text does not say which are its own. */
export interface PlacedRegion {
  readonly lines?: HeldLines;
  /** An edit touched it. */
  readonly moved: boolean;
}

/** The regions of one kind, name and branch: the recorded ones where the edit carried them, and the held text's own. */
interface Alike {
  /** `moved` when the edit touched the region, and `kept` when it left its first and last lines alone. */
  readonly recorded: { readonly block: ExecutionBlock; readonly lines: HeldLines; readonly moved: boolean; readonly kept: boolean }[];
  readonly held: HeldLines[];
}

/**
 * The held lines of each recorded region that are certain to be its own. A
 * region whose first and last lines the edit left stands between them. The
 * rest are read in runs of overlapping lines: in a run that has as many held
 * regions as recorded ones each stands at its turn, and in any other an edit
 * wrote or removed one of them, and nothing says which.
 */
function standing({ recorded, held }: Alike): ReadonlyMap<ExecutionBlock, HeldLines> {
  const own = new Map<ExecutionBlock, HeldLines>();
  const free = [...held];
  for (const { block, lines, kept } of recorded) {
    const at = kept ? free.findIndex((one) => one.startLine === lines.startLine && one.endLine === lines.endLine) : -1;
    if (at !== -1) own.set(block, free.splice(at, 1)[0]!);
  }
  const items: { readonly lines: HeldLines; readonly block?: ExecutionBlock }[] = [
    ...recorded.filter(({ block, moved }) => moved && !own.has(block)),
    ...free.map((lines) => ({ lines })),
  ].sort((left, right) => left.lines.startLine - right.lines.startLine || right.lines.endLine - left.lines.endLine);
  let rows: ExecutionBlock[] = [];
  let theirs: HeldLines[] = [];
  let last = 0;
  const close = (): void => {
    // The edit can carry two regions to one first line, so their turn is the recorded one.
    rows.sort((left, right) => left.startLine - right.startLine || right.endLine - left.endLine);
    if (rows.length === theirs.length) rows.forEach((block, turn) => own.set(block, theirs[turn]!));
    rows = [];
    theirs = [];
  };
  for (const { lines, block } of items) {
    if (lines.startLine > last) close();
    last = Math.max(last, lines.endLine);
    if (block === undefined) theirs.push(lines);
    else rows.push(block);
  }
  close();
  return own;
}

/** `module` with its regions where {@link placeRegions} has them, in their recorded order. */
export function placedModule(module: ExecutionModule, placement: Pick<Placement, 'place' | 'recorded' | 'held'>): ExecutionModule {
  const placed = placeRegions(module, placement);
  return { ...module, blocks: module.blocks.flatMap((block) => {
    const now = placed.get(block);
    return now?.lines === undefined ? [] : [{ ...block, startLine: now.lines.startLine, endLine: now.lines.endLine }];
  }) };
}
