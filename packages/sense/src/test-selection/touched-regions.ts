// compass: variance-authority.reach
import type { CoveringRegion } from './covering-change.js';
import type { LineRange } from './diff-lines.js';
import { firstAt } from './first-at.js';
import { merged } from '../unmerged-sharing.js';

/**
 * The regions a change lands in: on a line of the region outside every function
 * nested in it, so an edit inside a function changes that function, and not the
 * module or the function around it.
 */
export function touchedRegions(regions: readonly CoveringRegion[], changed: readonly LineRange[]): ReadonlySet<CoveringRegion> {
  if (changed.length === 0) return new Set();
  const lines = merged(changed);
  const functions = regions.filter((region) => region.kind === 'function').sort((one, other) => one.startLine - other.startLine);
  return new Set(regions.filter((region) => {
    const first = firstAt(lines.length, (at) => lines[at]!.end >= region.startLine);
    if (first === lines.length || lines[first]!.start > region.endLine) return false;
    const nested: LineRange[] = [];
    for (let at = firstAt(functions.length, (one) => functions[one]!.startLine >= region.startLine); at < functions.length && functions[at]!.startLine <= region.endLine; at += 1) {
      const inner = functions[at]!;
      if (nestedIn(inner, region)) nested.push({ start: inner.startLine, end: inner.endLine });
    }
    const inside = merged(nested);
    for (let at = first; at < lines.length && lines[at]!.start <= region.endLine; at += 1) {
      const [start, end] = [Math.max(lines[at]!.start, region.startLine), Math.min(lines[at]!.end, region.endLine)];
      // Merged runs never touch, so a range is all inside functions only when one run holds it.
      const run = inside[firstAt(inside.length, (one) => inside[one]!.end >= start)];
      if (run === undefined || start < run.start || end > run.end) return true;
    }
    return false;
  }));
}

/** Whether `inner` is a function written inside `region`: every function is inside its module, and a nested one carries its outer function's name. */
function nestedIn(inner: CoveringRegion, region: CoveringRegion): boolean {
  return inner !== region && inner.startLine >= region.startLine && inner.endLine <= region.endLine
    && (region.kind === 'module' || inner.name.startsWith(`${region.name}/`));
}
