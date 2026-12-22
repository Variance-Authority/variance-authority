// compass: variance-authority.reach
import { codeUnitOrder } from '@variance-authority/core/segment';
import { editLines, type EditLines, type PlacedLines } from './edit-lines.js';
import { firstAt } from './first-at.js';
import type { HeldLines, Hunk } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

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
  const edit = editLines(hunks);
  const taken = new Set<ExecutionBlock>();
  const standing = standingAt(now, taken);
  const renumbered = renumberedIn(edit, base);
  const pairs: (readonly [ExecutionBlock, ExecutionBlock])[] = [];
  const mismatched: (readonly [ExecutionBlock, ExecutionBlock])[] = [];
  const left = new Map<ExecutionBlock, PlacedLines>();
  for (const row of base.blocks) {
    const placed = edit.place(row);
    if (placed === undefined) continue;
    if (placed.moved) {
      if (row.source) left.set(row, placed);
      continue;
    }
    const there = standing(row, placed.lines);
    // On a region of another path that no edit explains, it is mismatched.
    const block = there.samePath() ?? (renumbered(row) ? there.sameBranch() : undefined);
    if (block === undefined) {
      const other = there.any();
      if (other !== undefined) mismatched.push([row, other]);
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
  // Last first, so the first is taken off the end.
  for (const block of [...now.blocks].reverse()) {
    if (block.source && !taken.has(block) && !landed.has(block)) listed(between, place(block, block), block);
  }
  const edited: { readonly of: string; readonly lines: HeldLines; readonly row?: ExecutionBlock; readonly block?: ExecutionBlock }[] = [];
  for (const [row, { lines, moved }] of left) {
    const kept = [row.startLine, row.endLine].every((line) => edit.place({ startLine: line, endLine: line })?.moved === false);
    const block = kept ? between.get(place(row, lines))?.pop() : undefined;
    // An untouched row is paired above or not at all: here it only keeps the region on its lines from an edited one.
    if (!moved) continue;
    if (block === undefined) edited.push({ of: alike(row), lines, row });
    else pairs.push([row, block]);
  }
  for (const block of [...between.values()].flatMap((there) => there.reverse())) edited.push({ of: alike(block), lines: block, block });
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

function listed(lists: Map<string, ExecutionBlock[]>, key: string, block: ExecutionBlock): void {
  const list = lists.get(key);
  if (list === undefined) lists.set(key, [block]);
  else list.push(block);
}

/** The regions of `now` no row has `taken` that stand on `lines` under a row's kind and name: each answer is the first in the module's order. */
function standingAt(now: ExecutionModule, taken: ReadonlySet<ExecutionBlock>): (row: ExecutionBlock, lines: HeldLines) => { any(): ExecutionBlock | undefined; samePath(): ExecutionBlock | undefined; sameBranch(): ExecutionBlock | undefined } {
  const lists = new Map<string, ExecutionBlock[]>();
  const place = ({ kind, name }: ExecutionBlock, { startLine, endLine }: HeldLines) => `${kind}\0${name}\0${startLine}\0${endLine}`;
  // Last first, so the first is read off the end and a taken one is dropped once.
  for (const block of [...now.blocks].reverse()) {
    if (!block.source) continue;
    const at = place(block, block);
    listed(lists, at, block);
    listed(lists, `${at}\0path\0${block.path}`, block);
    listed(lists, `${at}\0branch\0${leafOf(block.path)}`, block);
  }
  const first = (key: string): ExecutionBlock | undefined => {
    const list = lists.get(key);
    while (list !== undefined && list.length > 0 && taken.has(list.at(-1)!)) list.pop();
    return list?.at(-1);
  };
  return (row, lines) => {
    const at = place(row, lines);
    return { any: () => first(at), samePath: () => first(`${at}\0path\0${row.path}`), sameBranch: () => first(`${at}\0branch\0${leafOf(row.path)}`) };
  };
}

/**
 * Whether the edit can have renumbered an untouched row's branch: it wrote or
 * removed a line inside the function holding the row, before it. Only an edit
 * before a region in its own function moves its occurrence or its depth: a
 * sibling written or removed, an `else if` added, a statement wrapped. An edit
 * above the function moves its lines and leaves its path alone. A row no
 * function holds is renumbered by any edit above it.
 */
function renumberedIn(edit: EditLines, base: ExecutionModule): (row: ExecutionBlock) => boolean {
  const scopes = new Map<string, ExecutionBlock[]>();
  for (const block of base.blocks) if (block.path === 'entry') listed(scopes, block.name, block);
  const reach = new Map<string, readonly HeldLines[]>();
  for (const [name, blocks] of scopes) {
    let endLine = 0;
    reach.set(name, blocks.sort((a, b) => a.startLine - b.startLine).map((block) => ({ startLine: block.startLine, endLine: (endLine = Math.max(endLine, block.endLine)) })));
  }
  return (row) => {
    // The first that reaches the row's end starts first of those that do, so it is the outermost holding the row, or none is.
    const ends = reach.get(row.name) ?? [];
    const outer = ends[firstAt(ends.length, (at) => ends[at]!.endLine >= row.endLine)];
    const from = outer !== undefined && outer.startLine <= row.startLine ? outer.startLine : 0;
    return edit.place({ startLine: from, endLine: row.startLine })?.moved === true;
  };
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
