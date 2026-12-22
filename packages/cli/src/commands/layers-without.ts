/**
 * `variance layers --without`: what the structure would be without some
 * imports, told with the sentences a comparison with a base is told with.
 *
 * Whether the code still works without them is not asked here, and the last
 * line says so.
 */

// compass: variance-authority.reach.relations

import { plural } from '@variance-authority/help/tools';
import {
  layersWithout,
  type CutCycle,
  type FileCycle,
  type ImportCut,
  type PackageLayer,
} from '@variance-authority/sense/code-map';
import { packageCycles } from '@variance-authority/sense/packages';
import { OperatorError } from '../exit.js';
import { closedBy } from './layers-cycles.js';

/** The last line of every answer about a checkout nobody has edited yet. */
export const UNCHECKED = 'This reads the imports alone. It has checked nothing about behaviour.';

/** A count now, and what it would be. */
interface Would {
  readonly now: number;
  readonly without: number;
}

/** What `--without` answers beside the layer, cycle and tier moves. */
export interface WithoutAnswer {
  /** Each import left out, with how many files hold it. */
  readonly without: readonly (ImportCut & { readonly files: number })[];
  /** What each package that loses an import loads at runtime. */
  readonly closures: readonly { readonly package: string; readonly files: Would }[];
  /** The cycles the packages of a cycle that holds an import left out would still form. */
  readonly packageCyclesLeft: readonly (readonly string[])[];
  /** The cycles of files that hold an import left out. */
  readonly fileCycles: { readonly total: number; readonly cycles: readonly CutCycle[] };
  /** Always false: the imports are all that was read. */
  readonly behaviourChecked: false;
}

export function withoutOf(
  root: string,
  head: readonly PackageLayer[],
  cuts: readonly ImportCut[],
  listed: { readonly limit: number; readonly files: number },
): { readonly packages: readonly PackageLayer[]; readonly answer: WithoutAnswer } {
  const found = layersWithout(root, { cuts, ...listed });
  if (found === undefined) {
    throw new OperatorError('The code map here keeps no imports between files, so it cannot answer without one. `variance index` keeps them in a checkout git lists.');
  }
  found.cuts.forEach(({ unknown, files }, at) => {
    if (unknown !== undefined) throw new OperatorError(`\`${unknown}\` is neither a package nor a source file of the code map.`);
    if (files === 0) throw new OperatorError(`\`${cuts[at]!.from}\` does not import \`${cuts[at]!.to}\`.`);
  });
  const packages = found.packages!;
  const now = new Map(head.map((entry) => [entry.package, entry]));
  const then = new Map(packages.map((entry) => [entry.package, entry]));
  const losing = [...new Set(found.cuts.map((cut) => cut.package!))];
  const held = packageCycles(head).filter((cycle) => found.cuts.some((cut) => cut.package !== cut.taken && cycle.includes(cut.package!) && cycle.includes(cut.taken!)));
  return {
    packages,
    answer: {
      without: cuts.map((cut, at) => ({ ...cut, files: found.cuts[at]!.files })),
      closures: losing.map((name) => ({ package: name, files: { now: now.get(name)!.files, without: then.get(name)!.files } })),
      packageCyclesLeft: packageCycles(packages).filter((left) => held.some((cycle) => left.every((name) => cycle.includes(name)))),
      fileCycles: { total: found.total, cycles: found.cycles },
      behaviourChecked: false,
    },
  };
}

/** The files of a cycle that fit, and how many do not. */
function names({ count, files }: FileCycle): string {
  const rest = count - files.length;
  return `${files.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}.`;
}

/** What becomes of one cycle: it stands, it is gone, or smaller or weaker ones are left of it. */
function cycleLines(cycle: CutCycle): string[] {
  const [first] = cycle.left;
  const stands = first !== undefined && first.count === cycle.count && first.closedBy === cycle.closedBy;
  const more = cycle.leftTotal - cycle.left.length;
  return [
    `${plural(cycle.count, 'file')} ${stands ? 'still' : 'no longer'} import each other in a cycle${closedBy(cycle.closedBy)}: ${names(cycle)}`,
    ...(stands ? [] : cycle.left.map((left) => `${left.count} of them still do, in a cycle${closedBy(left.closedBy)}: ${names(left)}`)),
    ...(more > 0 ? [`${plural(more, 'more cycle')} of them not listed.`] : []),
  ];
}

/** The answer as text, around the sentences that tell the `moves`. */
export function withoutLines(answer: WithoutAnswer, moves: string): string {
  const packages = new Set(answer.closures.map((entry) => entry.package));
  const named = answer.without.map(({ from, to, files }) => `the import of ${to} in ${packages.has(from) ? `${plural(files, 'file')} of ${from}` : from}`);
  const more = answer.fileCycles.total - answer.fileCycles.cycles.length;
  return `${[
    `Without ${named.join(' and ')}:`,
    ...moves.trimEnd().split('\n'),
    ...answer.packageCyclesLeft.map((cycle) => `${plural(cycle.length, 'package')} still import each other in a cycle: ${cycle.join(', ')}.`),
    ...answer.fileCycles.cycles.flatMap(cycleLines),
    ...(more > 0 ? [`${plural(more, 'more cycle')} of files not listed.`] : []),
    ...answer.closures.map(({ package: name, files }) => (files.now === files.without
      ? `${name} still loads ${plural(files.now, 'file')}.`
      : `${name} loads ${plural(files.without, 'file')} instead of ${files.now}.`)),
    UNCHECKED,
  ].join('\n')}\n`;
}
