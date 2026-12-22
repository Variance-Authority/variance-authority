/**
 * The sentences `variance layers` prints about cycles: the files that import
 * each other, and the packages a change brought into one or out of it.
 */

// compass: variance-authority.reach.relations

import { plural } from '@variance-authority/help/tools';
import type { CycleMoves, PackageImport } from '@variance-authority/sense/packages';
import type { FileCycle, FileCycles } from '@variance-authority/sense/code-map';

type Show = (name: string) => string;

const asWritten: Show = (name) => name;

function imports(list: readonly PackageImport[], show: Show): string {
  return list.map(({ from, to }) => `${show(from)} takes ${show(to)}`).join(', ');
}

/** One group of lines for each cycle that differs from the base. */
export function cycleLines(moves: CycleMoves, show: Show = asWritten): string[][] {
  const now = moves.now.map(({ packages, added }) => [
    `${plural(packages.length, 'package')} now import each other in a cycle: ${packages.map(show).join(', ')}.`,
    ...(added.length > 0 ? [`Imports added between them: ${imports(added, show)}.`] : []),
  ]);
  const gone = moves.gone.map(({ packages, removed }) => [
    `${plural(packages.length, 'package')} no longer import each other in a cycle: ${packages.map(show).join(', ')}.`,
    ...(removed.length > 0 ? [`Imports removed: ${imports(removed, show)}.`] : []),
  ]);
  return [...now, ...gone];
}

const CLOSED: Record<FileCycle['closedBy'], string> = {
  import: '',
  dynamic: ' that only `import()` closes',
  type: ' that only type imports close',
  unknown: ' that imports of an unknown kind close',
};

/** What closes a cycle of files, as the end of the clause that names it. */
export function closedBy(by: FileCycle['closedBy']): string {
  return CLOSED[by];
}

/** Each cycle of files as a paragraph, then how many are not listed. */
export function fileCycleLines({ total, cycles }: FileCycles): string[] {
  const lines = cycles.flatMap(({ closedBy, count, files }) => {
    const rest = count > files.length ? ` and ${count - files.length} more` : '';
    return ['', `${plural(count, 'file')} import each other in a cycle${CLOSED[closedBy]}: ${files.join(', ')}${rest}.`];
  });
  return total > cycles.length ? [...lines, '', `${plural(total - cycles.length, 'more cycle')} of files not listed.`] : lines;
}
