// compass: variance-authority.reach
import type { CoveringRegion } from './covering-change.js';
import { merged, type LineRange } from './diff-lines.js';
import { firstAt } from './first-at.js';

/** Regions of one kind and name on the same lines, which a change lands in together, and the lines of the functions nested in them. */
interface Seat {
  readonly region: CoveringRegion;
  readonly nested: LineRange[];
}

/**
 * The regions a change lands in: on a line of the region outside every function
 * nested in it, so an edit inside a function changes that function, and not the
 * module or the function around it.
 */
export function touchedRegions(regions: readonly CoveringRegion[], changed: readonly LineRange[]): ReadonlySet<CoveringRegion> {
  if (changed.length === 0) return new Set();
  const lines = merged(changed);
  const seats = new Map<string, Seat>();
  const seatOf = ({ kind, name, startLine, endLine }: CoveringRegion): string => `${kind}\0${name}\0${startLine}\0${endLine}`;
  for (const region of regions) if (!seats.has(seatOf(region))) seats.set(seatOf(region), { region, nested: [] });
  nest([...seats.values()]);
  const touched = new Map([...seats].map(([key, seat]) => [key, landsIn(seat, lines)]));
  return new Set(regions.filter((region) => touched.get(seatOf(region))));
}

/**
 * Gives each function's lines to the module and to every region around it: a
 * nested one carries its outer function's name. The seats are walked down the
 * file, so a function looks only at the regions still open where it starts, and
 * not at every branch that carries its outer function's name.
 */
function nest(seats: readonly Seat[]): void {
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
      if (region.kind !== 'function') continue;
      const holds = (open: Seat[]): void => {
        closed(open, startLine);
        for (const seat of open) if (seat.region.endLine >= endLine) seat.nested.push({ start: startLine, end: endLine });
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
function landsIn({ region, nested }: Seat, lines: readonly LineRange[]): boolean {
  const inside = merged(nested);
  for (let at = firstAt(lines.length, (one) => lines[one]!.end >= region.startLine); at < lines.length && lines[at]!.start <= region.endLine; at += 1) {
    const [start, end] = [Math.max(lines[at]!.start, region.startLine), Math.min(lines[at]!.end, region.endLine)];
    // Merged runs never touch, so a range is all inside functions only when one run holds it.
    const run = inside[firstAt(inside.length, (one) => inside[one]!.end >= start)];
    if (run === undefined || start < run.start || end > run.end) return true;
  }
  return false;
}
