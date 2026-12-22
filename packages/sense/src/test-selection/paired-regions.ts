// compass: variance-authority.reach
import { placeThrough, type HeldLines, type Hunk } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

/** Where an edit carried a range: `moved` when it touched one of its lines ({@link placeThrough}). */
type Carried = NonNullable<ReturnType<typeof placeThrough>>;

/** Rows of one kind, name and branch whose own region the edit does not say, and the regions on their lines that may be one of them. */
export interface Unplaced {
  readonly rows: readonly ExecutionBlock[];
  readonly candidates: readonly ExecutionBlock[];
}

/** Rows paired with regions through the diff, and the rows and regions it cannot pair and does not say are gone or new. */
export interface Paired {
  readonly pairs: readonly (readonly [ExecutionBlock, ExecutionBlock])[];
  /** Each row with the region it landed on, which it is not paired with. */
  readonly mismatched: readonly (readonly [ExecutionBlock, ExecutionBlock])[];
  /** Rows an edit touched and left without a certain region now, with the regions that may be one of them: neither gone nor written. */
  readonly unplaced: readonly Unplaced[];
}

/**
 * The source regions both records hold, each with its row at the base, paired
 * through the diff between the two texts. Neither an address, which counts
 * siblings of one name, nor the cases can say which sibling an edit wrote.
 */
export function matchedThrough(
  base: ExecutionModule,
  now: ExecutionModule,
  hunks: readonly Hunk[],
): Paired {
  const named = new Map<string, ExecutionBlock[]>();
  const key = (block: ExecutionBlock) => `${block.kind}\0${block.name}`;
  for (const block of now.blocks) {
    if (!block.source) continue;
    const group = named.get(key(block));
    if (group === undefined) named.set(key(block), [block]);
    else group.push(block);
  }
  const taken = new Set<ExecutionBlock>();
  const pairs: (readonly [ExecutionBlock, ExecutionBlock])[] = [];
  const mismatched: (readonly [ExecutionBlock, ExecutionBlock])[] = [];
  const left = new Map<ExecutionBlock, Carried>();
  for (const row of base.blocks) {
    const placed = placeThrough(hunks, row);
    if (placed === undefined) continue;
    if (placed.moved) {
      if (row.source) left.set(row, placed);
      continue;
    }
    const there = (named.get(key(row)) ?? []).filter((block) =>
      !taken.has(block) && block.startLine === placed.lines.startLine && block.endLine === placed.lines.endLine);
    // On a region of another path that no edit explains, it is mismatched.
    const block = there.find((one) => one.path === row.path) ?? there.find((one) => renumberedBy(hunks, base, row, one));
    if (block === undefined) {
      if (there[0] !== undefined) mismatched.push([row, there[0]]);
      else if (row.source) left.set(row, placed);
      continue;
    }
    taken.add(block);
    pairs.push([row, block]);
  }
  // An edited row is carried to an approximate range, so every untouched one takes its own first.
  const landed = new Set(mismatched.map(([, block]) => block));
  const { own, unplaced } = pairEdited(left, now.blocks.filter((block) => block.source && !taken.has(block) && !landed.has(block)), hunks);
  // An untouched row takes no region here: it only keeps the one on its lines from an edited row.
  for (const [row, block] of own) if (left.get(row)!.moved) pairs.push([row, block]);
  return { pairs, mismatched, unplaced };
}

/**
 * Whether an edit can have renumbered `row` into `block`: both are the same
 * branch of their region ({@link leafOf}), and the diff wrote or removed a line
 * inside the function holding the row, before it. Only an edit before a region
 * in its own function moves its occurrence or its depth: a sibling written or
 * removed, an `else if` added, a statement wrapped. An edit above the function
 * moves its lines and leaves its path alone. A row no function holds is
 * renumbered by any edit above it.
 */
function renumberedBy(hunks: readonly Hunk[], base: ExecutionModule, row: ExecutionBlock, block: ExecutionBlock): boolean {
  if (leafOf(row.path) !== leafOf(block.path)) return false;
  const scope = base.blocks.find((one) => one.name === row.name && one.path === 'entry' &&
    one.startLine <= row.startLine && one.endLine >= row.endLine);
  const from = scope?.startLine ?? 0;
  return hunks.some((hunk) => {
    const last = hunk.oldCount === 0 ? hunk.oldStart : hunk.oldStart + hunk.oldCount - 1;
    return hunk.oldStart < row.startLine && last >= from;
  });
}

/**
 * Which region of `held`, those now, each of `rows` is, by where the edit
 * carried it. Only regions of one kind, name and branch are compared
 * ({@link leafOf}), and {@link standing} says which is which.
 */
function pairEdited(
  rows: ReadonlyMap<ExecutionBlock, Carried>,
  held: readonly ExecutionBlock[],
  hunks: readonly Hunk[],
): { readonly own: ReadonlyMap<ExecutionBlock, ExecutionBlock>; readonly unplaced: readonly Unplaced[] } {
  const alike = new Map<string, { recorded: Recorded[]; held: ExecutionBlock[] }>();
  const group = ({ kind, name, path }: ExecutionBlock) => {
    // A function with no name is numbered by its turn in the text (`anon#0`), and one written above it takes the number.
    const key = `${kind}\0${name.replace(/#\d+/g, '')}\0${leafOf(path)}`;
    const found = alike.get(key) ?? { recorded: [], held: [] };
    alike.set(key, found);
    return found;
  };
  for (const region of held) group(region).held.push(region);
  for (const [row, placed] of rows) {
    const kept = [row.startLine, row.endLine].every((line) => placeThrough(hunks, { startLine: line, endLine: line })?.moved === false);
    group(row).recorded.push({ row, ...placed, kept });
  }
  const own = new Map<ExecutionBlock, ExecutionBlock>();
  const unplaced: Unplaced[] = [];
  for (const regions of alike.values()) standing(regions, own, unplaced);
  return { own, unplaced };
}

/** A region before the edit where the edit carried it: `moved` when it touched the region, `kept` when it left its first and last lines alone. */
interface Recorded extends Carried {
  readonly row: ExecutionBlock;
  readonly kept: boolean;
}

/**
 * Reads the regions of one kind, name and branch into `own` and `unplaced`. A
 * region whose first and last lines the edit left stands between them. The rest
 * are read in runs of overlapping lines: in a run that has as many held regions
 * as recorded ones each stands at its turn, and in any other an edit wrote or
 * removed one of them, and nothing says which.
 */
function standing(
  { recorded, held }: { readonly recorded: readonly Recorded[]; readonly held: readonly ExecutionBlock[] },
  own: Map<ExecutionBlock, ExecutionBlock>,
  unplaced: Unplaced[],
): void {
  const free = [...held];
  for (const { row, lines, kept } of recorded) {
    const at = kept ? free.findIndex((one) => one.startLine === lines.startLine && one.endLine === lines.endLine) : -1;
    if (at !== -1) own.set(row, free.splice(at, 1)[0]!);
  }
  const items: { readonly lines: HeldLines; readonly row?: ExecutionBlock; readonly region?: ExecutionBlock }[] = [
    ...recorded.filter(({ row, moved }) => moved && !own.has(row)),
    ...free.map((region) => ({ lines: region, region })),
  ].sort((left, right) => left.lines.startLine - right.lines.startLine || right.lines.endLine - left.lines.endLine);
  let rows: ExecutionBlock[] = [];
  let theirs: ExecutionBlock[] = [];
  let last = 0;
  const close = (): void => {
    // The edit can carry two regions to one first line, so their turn is the recorded one.
    rows.sort((left, right) => left.startLine - right.startLine || right.endLine - left.endLine);
    if (rows.length === theirs.length) rows.forEach((row, turn) => own.set(row, theirs[turn]!));
    else if (rows.length > 0 && theirs.length > 0) unplaced.push({ rows, candidates: theirs });
    rows = [];
    theirs = [];
  };
  for (const { lines, row, region } of items) {
    if (lines.startLine > last) close();
    last = Math.max(last, lines.endLine);
    if (row !== undefined) rows.push(row);
    if (region !== undefined) theirs.push(region);
  }
  close();
}

/**
 * The last segment of a structural path without its occurrence: `if#1/then` and
 * `for#0/body/if#0/then` are `then`, and never `else`. An edit can renumber a
 * branch or nest it deeper; it cannot turn one branch into another.
 */
function leafOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/#\d+$/, '');
}
