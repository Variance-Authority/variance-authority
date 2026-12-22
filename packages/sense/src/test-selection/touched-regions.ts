// compass: variance-authority.reach
import type { CoveringRegion } from './covering-change.js';
import { merged, type LineRange } from './diff-lines.js';
import { firstAt, rowsOver } from './first-at.js';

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

/** Gives each function's lines to the module and to every region around it: a nested one carries its outer function's name. */
function nest(seats: readonly Seat[]): void {
  const modules = seats.filter(({ region }) => region.kind === 'module');
  const named = new Map<string, Seat[]>();
  for (const seat of seats) {
    if (seat.region.kind === 'module') continue;
    const alike = named.get(seat.region.name);
    if (alike === undefined) named.set(seat.region.name, [seat]);
    else alike.push(seat);
  }
  const over = new Map([...named].map(([name, alike]) => [name, rowsOver(alike, ({ region }) => region.startLine, ({ region }) => region.endLine)]));
  for (const { region: inner } of seats) {
    if (inner.kind !== 'function') continue;
    const { startLine, endLine, name } = inner;
    const around = (one: Seat): boolean => one.region.startLine <= startLine && one.region.endLine >= endLine;
    const holding = modules.filter(around);
    for (let cut = name.indexOf('/'); cut >= 0; cut = name.indexOf('/', cut + 1)) {
      holding.push(...over.get(name.slice(0, cut))?.(startLine, endLine).filter(around) ?? []);
    }
    for (const seat of holding) seat.nested.push({ start: startLine, end: endLine });
  }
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
