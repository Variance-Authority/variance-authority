/**
 * `variance layers --without`: what the structure would be without some
 * imports, told with the sentences a comparison with a base is told with.
 *
 * Whether the code still works without them is not asked here, and the last
 * line says so.
 */

// compass: variance-authority.reach.relations

import { plural } from '@variance-authority/help/tools';
import { layersWithout, packageCycles, type CutCycle, type ImportCut, type PackageLayer } from '@variance-authority/sense';
import { OperatorError } from '../exit.js';
import { closedBy } from './layers-cycles.js';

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
  readonly closures: readonly { readonly package: string; readonly files: Would; readonly lines: Would }[];
  /** Cycles of packages that hold an import left out and are not gone: the packages still in one. */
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
  const losers = new Set(losing.filter((name) => now.get(name)!.takes.some((taken) => !then.get(name)!.takes.includes(taken))));
  const left = packageCycles(packages);
  return {
    packages,
    answer: {
      without: cuts.map((cut, at) => ({ ...cut, files: found.cuts[at]!.files })),
      closures: losing.map((name) => {
        const [was, is] = [now.get(name)!, then.get(name)!];
        return { package: name, files: { now: was.files, without: is.files }, lines: { now: was.lines, without: is.lines } };
      }),
      packageCyclesLeft: packageCycles(head)
        .filter((cycle) => cycle.some((name) => losers.has(name)))
        .flatMap((cycle) => left.filter((still) => still.every((name) => cycle.includes(name)))),
      fileCycles: { total: found.total, cycles: found.cycles },
      behaviourChecked: false,
    },
  };
}

function cycleLine({ closedBy: by, count, files, left, leftFiles }: CutCycle): string {
  const names = left === 0 ? files : leftFiles;
  const rest = (left === 0 ? count : left) - names.length;
  const verb = left === 0 ? `${plural(count, 'file')} no longer import` : `${left} of ${plural(count, 'file')} still import`;
  return `${verb} each other in a cycle${closedBy(by)}: ${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}.`;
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
    ...answer.fileCycles.cycles.map(cycleLine),
    ...(more > 0 ? [`${plural(more, 'more cycle')} of files not listed.`] : []),
    ...answer.closures
      .filter(({ files }) => files.now !== files.without)
      .map(({ package: name, files }) => `${name} loads ${plural(files.without, 'file')} instead of ${files.now}.`),
    'This reads the imports alone. It has checked nothing about behaviour.',
  ].join('\n')}\n`;
}
