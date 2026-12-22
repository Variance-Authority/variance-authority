// compass: variance-authority.reach
import type { HeldLines } from './placed.js';
import type { ExecutionBlock } from './reverse.js';

/** What tells one source region from another in one text. */
export type RegionAt = Pick<ExecutionBlock, 'kind' | 'name' | 'path'> & HeldLines;

/** Where an edit carried a range: absent when it removed every line, `moved` when it touched one (`placeThrough`). */
export type PlaceRange = (range: HeldLines) => { readonly lines: HeldLines; readonly moved: boolean } | undefined;

/** Which region of the text after an edit each region before it is. */
export interface OwnRegions<Row, Held> {
  /** The regions that are certain, each with its own. */
  readonly own: ReadonlyMap<Row, Held>;
  /**
   * The regions an edit touched whose own nothing says, with every region that
   * may be one of them. A touched region in neither is gone: no region of its
   * kind, name and branch is left for it.
   */
  readonly unplaced: readonly Unplaced<Row, Held>[];
}

/** Regions of one kind, name and branch the edit left without a certain place, and those they may stand on. */
export interface Unplaced<Row, Held> {
  readonly rows: readonly Row[];
  readonly candidates: readonly Held[];
}

/**
 * Which of the regions `held` each of `rows` is, `rows` being those before an
 * edit and `held` those after it, both of source. Only regions of one kind,
 * name and branch are compared ({@link leafOf}), and only a certain one is
 * given ({@link standing}): one edit can join a function's last line and a
 * function written under it, so the lines it carries a region to may hold two.
 */
export function ownRegions<Row extends RegionAt, Held extends RegionAt>(rows: Iterable<Row>, held: Iterable<Held>, place: PlaceRange): OwnRegions<Row, Held> {
  const alike = new Map<string, { recorded: Recorded<Row>[]; held: Held[] }>();
  const group = ({ kind, name, path }: RegionAt) => {
    // A function with no name is numbered by its turn in the text (`anon#0`), and one written above it takes the number.
    const key = `${kind}\0${name.replace(/#\d+/g, '')}\0${leafOf(path)}`;
    const found = alike.get(key) ?? { recorded: [], held: [] };
    alike.set(key, found);
    return found;
  };
  for (const region of held) group(region).held.push(region);
  for (const row of rows) {
    const placed = place(row);
    if (placed === undefined) continue;
    const kept = [row.startLine, row.endLine].every((line) => place({ startLine: line, endLine: line })?.moved === false);
    group(row).recorded.push({ row, ...placed, kept });
  }
  const own = new Map<Row, Held>();
  const unplaced: Unplaced<Row, Held>[] = [];
  for (const regions of alike.values()) {
    const certain = standing(regions);
    for (const [row, region] of certain) own.set(row, region);
    const claimed = new Set(certain.values());
    const candidates = regions.held.filter((region) => !claimed.has(region));
    const unsaid = regions.recorded.filter(({ row, moved }) => moved && !certain.has(row)).map(({ row }) => row);
    if (unsaid.length > 0 && candidates.length > 0) unplaced.push({ rows: unsaid, candidates });
  }
  return { own, unplaced };
}

/** A region before the edit where the edit carried it: `moved` when it touched the region, `kept` when it left its first and last lines alone. */
interface Recorded<Row> {
  readonly row: Row;
  readonly lines: HeldLines;
  readonly moved: boolean;
  readonly kept: boolean;
}

/**
 * The region of each recorded one that is certain to be its own. A region
 * whose first and last lines the edit left stands between them. The rest are
 * read in runs of overlapping lines: in a run that has as many held regions as
 * recorded ones each stands at its turn, and in any other an edit wrote or
 * removed one of them, and nothing says which.
 */
function standing<Row extends RegionAt, Held extends RegionAt>(
  { recorded, held }: { readonly recorded: readonly Recorded<Row>[]; readonly held: readonly Held[] },
): ReadonlyMap<Row, Held> {
  const own = new Map<Row, Held>();
  const free = [...held];
  for (const { row, lines, kept } of recorded) {
    const at = kept ? free.findIndex((one) => one.startLine === lines.startLine && one.endLine === lines.endLine) : -1;
    if (at !== -1) own.set(row, free.splice(at, 1)[0]!);
  }
  const items: { readonly lines: HeldLines; readonly row?: Row; readonly region?: Held }[] = [
    ...recorded.filter(({ row, moved }) => moved && !own.has(row)),
    ...free.map((region) => ({ lines: region, region })),
  ].sort((left, right) => left.lines.startLine - right.lines.startLine || right.lines.endLine - left.lines.endLine);
  let rows: Row[] = [];
  let theirs: Held[] = [];
  let last = 0;
  const close = (): void => {
    // The edit can carry two regions to one first line, so their turn is the recorded one.
    rows.sort((left, right) => left.startLine - right.startLine || right.endLine - left.endLine);
    if (rows.length === theirs.length) rows.forEach((row, turn) => own.set(row, theirs[turn]!));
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
  return own;
}

/**
 * The last segment of a structural path without its occurrence: `if#1/then` and
 * `for#0/body/if#0/then` are `then`, and never `else`. An edit can renumber a
 * branch or nest it deeper; it cannot turn one branch into another.
 */
export function leafOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/#\d+$/, '');
}
