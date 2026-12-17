/**
 * The sentences `variance layers` prints about packages that import each other
 * in a cycle: the ones a checkout holds, and the ones a change closed, changed
 * or opened.
 */

// compass: variance-authority.reach.relations

import { plural } from '@variance-authority/help/tools';
import type { CycleMoves, PackageImport } from '@variance-authority/sense';

type Show = (name: string) => string;

const asWritten: Show = (name) => name;

function imports(list: readonly PackageImport[], show: Show): string {
  return list.map(({ from, to }) => `${show(from)} takes ${show(to)}`).join(', ');
}

/** One group of lines for each cycle that differs from the base. */
export function cycleLines(moves: CycleMoves, show: Show = asWritten): string[][] {
  const now = moves.now.map(({ packages, joined, left, added, removed }) => [
    `${plural(packages.length, 'package')} now import each other in a cycle: ${packages.map(show).join(', ')}.`,
    ...(joined.length > 0 && joined.length < packages.length ? [`Joined a cycle the base has: ${joined.map(show).join(', ')}.`] : []),
    ...(left.length > 0 ? [`No longer in it: ${left.map(show).join(', ')}.`] : []),
    ...(added.length > 0 ? [`Imports added between them: ${imports(added, show)}.`] : []),
    ...(left.length > 0 && removed.length > 0 ? [`Imports removed: ${imports(removed, show)}.`] : []),
  ]);
  const gone = moves.gone.map(({ packages, removed }) => [
    `${plural(packages.length, 'package')} no longer import each other in a cycle: ${packages.map(show).join(', ')}.`,
    ...(removed.length > 0 ? [`Imports removed: ${imports(removed, show)}.`] : []),
  ]);
  return [...now, ...gone];
}

/** The cycles a listing holds, after a blank line, or nothing. */
export function listedCycles(cycles: readonly (readonly string[])[]): string[] {
  if (cycles.length === 0) return [];
  return ['', ...cycles.map((cycle) => `${plural(cycle.length, 'package')} import each other in a cycle: ${cycle.join(', ')}.`)];
}
