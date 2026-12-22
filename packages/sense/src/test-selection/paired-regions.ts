// compass: variance-authority.reach
import { codeUnitOrder } from '@variance-authority/core/segment';
import { placeThrough, type HeldLines, type Hunk } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

/** Where an edit carried a range: `moved` when it touched one of its lines ({@link placeThrough}). */
type Carried = NonNullable<ReturnType<typeof placeThrough>>;

/** Rows of one kind, name and branch whose own region the edit does not say, and the regions on their lines that may be one of them. */
interface Unplaced {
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
  // An edited row is carried to an approximate range, so every untouched one takes its own first. Then one
  // whose first and last lines the edit left takes the region between them.
  const landed = new Set(mismatched.map(([, block]) => block));
  const between = new Map<string, ExecutionBlock[]>();
  const place = (block: ExecutionBlock, lines: HeldLines) => `${alike(block)}\0${lines.startLine}\0${lines.endLine}`;
  for (const block of now.blocks) {
    if (!block.source || taken.has(block) || landed.has(block)) continue;
    const there = between.get(place(block, block));
    if (there === undefined) between.set(place(block, block), [block]);
    else there.push(block);
  }
  const edited: { readonly of: string; readonly lines: HeldLines; readonly row?: ExecutionBlock; readonly block?: ExecutionBlock }[] = [];
  for (const [row, { lines, moved }] of left) {
    const kept = [row.startLine, row.endLine].every((line) => placeThrough(hunks, { startLine: line, endLine: line })?.moved === false);
    const block = kept ? between.get(place(row, lines))?.shift() : undefined;
    // An untouched row is paired above or not at all: here it only keeps the region on its lines from an edited one.
    if (!moved) continue;
    if (block === undefined) edited.push({ of: alike(row), lines, row });
    else pairs.push([row, block]);
  }
  for (const block of [...between.values()].flat()) edited.push({ of: alike(block), lines: block, block });
  // The rest are read in runs of overlapping lines. In a run that holds as many regions as rows each stands at its
  // turn; in any other an edit wrote or removed one of them, and nothing says which.
  edited.sort((a, b) => codeUnitOrder(a.of, b.of) || a.lines.startLine - b.lines.startLine || b.lines.endLine - a.lines.endLine);
  const unplaced: Unplaced[] = [];
  for (let from = 0, to = 0; from < edited.length; from = to) {
    for (let last = 0; to < edited.length && edited[to]!.of === edited[from]!.of && (to === from || edited[to]!.lines.startLine <= last); to += 1) {
      last = Math.max(last, edited[to]!.lines.endLine);
    }
    const run = edited.slice(from, to);
    // The edit can carry two rows to one first line, so their turn is the recorded one.
    const rows = run.flatMap(({ row }) => row ?? []).sort((a, b) => a.startLine - b.startLine || b.endLine - a.endLine);
    const candidates = run.flatMap(({ block }) => block ?? []);
    if (rows.length === candidates.length) rows.forEach((row, turn) => pairs.push([row, candidates[turn]!]));
    else if (rows.length > 0 && candidates.length > 0) unplaced.push({ rows, candidates });
  }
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
 * What an edit leaves alone in a region: its kind, its name and its branch
 * ({@link leafOf}). A function with no name is numbered by its turn in the text
 * (`anon#0`), and one written above it takes the number, so that is left out.
 */
function alike({ kind, name, path }: ExecutionBlock): string {
  return `${kind}\0${name.replace(/#\d+/g, '')}\0${leafOf(path)}`;
}

/**
 * The last segment of a structural path without its occurrence: `if#1/then` and
 * `for#0/body/if#0/then` are `then`, and never `else`. An edit can renumber a
 * branch or nest it deeper; it cannot turn one branch into another.
 */
function leafOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/#\d+$/, '');
}
