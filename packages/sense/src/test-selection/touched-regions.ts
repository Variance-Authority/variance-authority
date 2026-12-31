// compass: variance-authority.reach
import type { CoveringRegion } from './covering-change.js';
import { regionLines, type LineRange } from './diff-lines.js';
import { lineRuns, type LineRuns } from './line-runs.js';

/** What placing an edit asks of a region. */
type Placed = Pick<CoveringRegion, 'kind' | 'name' | 'startLine' | 'endLine'>;

/** Regions of one kind and name on the same lines, which a change lands in together, and the lines of the functions nested in them. */
interface Seat {
  readonly region: Placed;
  readonly nested: LineRange[];
}

/**
 * The regions a change lands in: on a line of the region outside every function
 * nested in it, so an edit inside a function changes that function, and not the
 * module or the function around it.
 */
export function touchedRegions<Region extends Placed>(regions: readonly Region[], changed: readonly LineRange[]): ReadonlySet<Region> {
  return landing(regions, changed, regionLines);
}

/**
 * The regions a change may land in: those `touchedRegions` names, and those
 * whose changed line is also the first or the last line of a function nested in
 * them, `xs.map((x) => {`, since the line may be an edit of either.
 */
export function maybeTouchedRegions<Region extends Placed>(regions: readonly Region[], changed: readonly LineRange[]): ReadonlySet<Region> {
  return landing(regions, changed, ({ startLine, endLine }) => ({ start: startLine + 1, end: endLine - 1 }));
}

/**
 * `touched`, and the parts of each function and top level in it: the branches,
 * loops and the like which carry its name and stand on its lines. Those of the
 * top level carry none. A function nested in it carries another name, and its
 * text did not change.
 */
export function withParts<Region extends Placed>(regions: readonly Region[], touched: ReadonlySet<Region>): ReadonlySet<Region> {
  const owners = new Map<string, Region[]>();
  for (const region of touched) {
    if (region.kind !== 'function' && region.kind !== 'module') continue;
    const name = region.kind === 'module' ? '' : region.name;
    const named = owners.get(name);
    if (named === undefined) owners.set(name, [region]);
    else named.push(region);
  }
  return new Set(regions.filter((region) => touched.has(region) || (region.kind !== 'module' && (owners.get(region.name) ?? [])
    .some((one) => one.startLine <= region.startLine && region.endLine <= one.endLine))));
}

/** The regions with a changed line outside `held` of every function nested in them. */
function landing<Region extends Placed>(regions: readonly Region[], changed: readonly LineRange[], held: (nested: Placed) => LineRange): ReadonlySet<Region> {
  if (changed.length === 0) return new Set();
  const lines = lineRuns(changed);
  const seats = new Map<string, Seat>();
  const seatOf = ({ kind, name, startLine, endLine }: Placed): string => `${kind}\0${name}\0${startLine}\0${endLine}`;
  for (const region of regions) if (!seats.has(seatOf(region))) seats.set(seatOf(region), { region, nested: [] });
  nest([...seats.values()], held);
  const touched = new Map([...seats].map(([key, seat]) => [key, landsIn(seat, lines)]));
  return new Set(regions.filter((region) => touched.get(seatOf(region))));
}

/**
 * Gives the lines `held` names of each function to the module and to every region around it: a
 * nested one carries its outer function's name. The seats are walked down the
 * file, so a function looks only at the regions still open where it starts, and
 * not at every branch that carries its outer function's name.
 */
function nest(seats: readonly Seat[], held: (nested: Placed) => LineRange): void {
  const down = [...seats].sort((a, b) => a.region.startLine - b.region.startLine || b.region.endLine - a.region.endLine);
  const modules: Seat[] = [];
  const named = new Map<string, Seat[]>();
  for (let first = 0, next = 0; first < down.length; first = next) {
    const { startLine, endLine } = down[first]!.region;
    // Regions on the very same lines are around each other, so all of them open before any looks.
    for (; next < down.length && down[next]!.region.startLine === startLine && down[next]!.region.endLine === endLine; next += 1) {
      const { kind, name } = down[next]!.region;
      let open = kind === 'module' ? modules : named.get(name);
      if (open === undefined) named.set(name, (open = []));
      closed(open, startLine);
      open.push(down[next]!);
    }
    for (const { region } of down.slice(first, next)) {
      const lines = held(region);
      if (region.kind !== 'function' || lines.start > lines.end) continue;
      const holds = (open: Seat[]): void => {
        closed(open, startLine);
        for (const seat of open) if (seat.region.endLine >= endLine) seat.nested.push(lines);
      };
      holds(modules);
      for (let cut = region.name.indexOf('/'); cut >= 0; cut = region.name.indexOf('/', cut + 1)) {
        holds(named.get(region.name.slice(0, cut)) ?? []);
      }
    }
  }
}

/** Drops the innermost regions that ended before `line`. */
function closed(open: Seat[], line: number): void {
  while (open.length > 0 && open.at(-1)!.region.endLine < line) open.pop();
}

/** Whether a changed run of `lines` holds a line of the seat's region outside every function in it. */
function landsIn({ region, nested }: Seat, lines: LineRuns): boolean {
  return lineRuns(nested).outside(regionLines(region)).some((own) => lines.meet(own));
}
