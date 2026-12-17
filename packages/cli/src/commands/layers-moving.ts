/**
 * `variance layers --move`: what the structure would be with some files in
 * another package, told with the sentences a comparison with a base is told
 * with.
 */

// compass: variance-authority.reach.relations

import { plural } from '@variance-authority/help/tools';
import { layersMoving, type PackageLayer } from '@variance-authority/sense';
import { OperatorError } from '../exit.js';
import type { ParsedLayers } from '../layers-args.js';
import { UNCHECKED } from './layers-without.js';

/** What `--move` answers beside the layer, cycle and tier moves. */
export interface MovingAnswer {
  /** The files and folders asked about, and the package they would be in. */
  readonly move: readonly string[];
  readonly to: string;
  /** How many files would change package. */
  readonly files: number;
  /** Always false: the imports are all that was read. */
  readonly behaviourChecked: false;
}

export function movingOf(
  root: string,
  head: readonly PackageLayer[],
  { paths, to }: NonNullable<ParsedLayers['moving']>,
): { readonly packages: readonly PackageLayer[]; readonly answer: MovingAnswer } {
  if (!head.some((entry) => entry.package === to)) throw new OperatorError(`\`${to}\` is not a package of the code map.`);
  const found = layersMoving(root, paths, to);
  if (found === undefined) {
    throw new OperatorError('The code map here keeps no imports between files, so it cannot answer for a move. `variance index` keeps them in a checkout git lists.');
  }
  if (found.unknown !== undefined) throw new OperatorError(`\`${found.unknown}\` is neither a source file of the code map nor a folder that holds one.`);
  if (found.packages === undefined) throw new OperatorError(`Nothing would move: ${to} holds these files already.`);
  return { packages: found.packages, answer: { move: paths, to, files: found.files, behaviourChecked: false } };
}

/** The answer as text, around the sentences that tell the `moves`. */
export function movingLines({ move, to, files }: MovingAnswer, moves: string): string {
  const named = files === 1 && move.length === 1 ? move[0]! : plural(files, 'file');
  return `With ${named} in ${to}:\n${moves}${UNCHECKED}\n`;
}
