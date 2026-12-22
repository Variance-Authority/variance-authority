// compass: variance-authority.reach
import type { HeldLines } from './placed.js';
import type { ExecutionBlock } from './reverse.js';

/** What tells one source region from another in one text. */
export type RegionAt = Pick<ExecutionBlock, 'kind' | 'name' | 'path'> & HeldLines;

/** Where an edit carried a range: `moved` when it touched one of its lines (`placeThrough`). */
export interface Carried {
  readonly lines: HeldLines;
  readonly moved: boolean;
}

/** Which region of the text after an edit each region before it is. */
export interface OwnRegions<Row, Held> {
  /** The regions the edit says the place of, each with its own. */
  readonly own: ReadonlyMap<Row, Held>;
  /**
   * The touched regions whose own the edit does not say, with those on their
   * lines that may be one of them. A touched region in neither is gone: no
   * region of its kind, name and branch stands on its lines.
   */
  readonly unplaced: readonly Unplaced<Row, Held>[];
}

/** Regions of one kind, name and branch whose place the edit does not say, and those on their lines. */
export interface Unplaced<Row, Held> {
  readonly rows: readonly Row[];
  readonly candidates: readonly Held[];
}

/**
 * Which of the regions `held` each of `rows` is: `rows` are those before an
 * edit, where it carried them, and `held` those after it, both of source. Only
 * regions of one kind, name and branch are compared ({@link leafOf}), and
 * {@link standing} says which is which.
 */
export function ownRegions<Row extends RegionAt, Held extends RegionAt>(
  rows: ReadonlyMap<Row, Carried>,
  held: Iterable<Held>,
  place: (range: HeldLines) => Carried | undefined,
): OwnRegions<Row, Held> {
  const alike = new Map<string, { recorded: Recorded<Row>[]; held: Held[] }>();
  const group = ({ kind, name, path }: RegionAt) => {
    // A function with no name is numbered by its turn in the text (`anon#0`), and one written above it takes the number.
    const key = `${kind}\0${name.replace(/#\d+/g, '')}\0${leafOf(path)}`;
    const found = alike.get(key) ?? { recorded: [], held: [] };
    alike.set(key, found);
    return found;
  };
  for (const region of held) group(region).held.push(region);
  for (const [row, placed] of rows) {
    const kept = [row.startLine, row.endLine].every((line) => place({ startLine: line, endLine: line })?.moved === false);
    group(row).recorded.push({ row, ...placed, kept });
  }
  const own = new Map<Row, Held>();
  const unplaced: Unplaced<Row, Held>[] = [];
  for (const regions of alike.values()) standing(regions, own, unplaced);
  return { own, unplaced };
}

/** A region before the edit where the edit carried it: `moved` when it touched the region, `kept` when it left its first and last lines alone. */
interface Recorded<Row> extends Carried {
  readonly row: Row;
  readonly kept: boolean;
}

/**
 * Reads the regions of one kind, name and branch into `own` and `unplaced`. A
 * region whose first and last lines the edit left stands between them. The rest
 * are read in runs of overlapping lines: in a run that has as many held regions
 * as recorded ones each stands at its turn, and in any other an edit wrote or
 * removed one of them, and nothing says which.
 */
function standing<Row extends RegionAt, Held extends RegionAt>(
  { recorded, held }: { readonly recorded: readonly Recorded<Row>[]; readonly held: readonly Held[] },
  own: Map<Row, Held>,
  unplaced: Unplaced<Row, Held>[],
): void {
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
export function leafOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).replace(/#\d+$/, '');
}
