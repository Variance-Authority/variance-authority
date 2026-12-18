// compass: variance-authority.reach.relations
/** The part of the Map a start point reaches through the indexed file graph. */

import { entryPoints, pathsOf, refusalFor } from '@variance-authority/mcp/tools';
import type { DrawnMap, ViewMap } from '@variance-authority/report/map';
import { sourceTreeOf } from '@variance-authority/sense';
import { OperatorError } from '../exit.js';

/** Project the file walk onto the packages the current code map names. */
export async function mapFrom(root: string, map: ViewMap, from: string): Promise<DrawnMap> {
  if ('unread' in map) throw new OperatorError(`view: ${map.unread}`);
  const tree = await sourceTreeOf(root);
  if (tree === null) throw new OperatorError('view: run `variance index` to prepare the source tree.');
  if (!map.current || tree.indexDigest == null || tree.indexDigest !== map.indexDigest) {
    throw new OperatorError('view: the source index moved after the code map was made. Run `variance index`.');
  }
  const start = pathsOf(from)[0] ?? from;
  const { files, unmatched } = entryPoints([start], { root, entries: (path, width) => tree.entries(path, width) });
  const refusal = refusalFor(unmatched, root);
  if (refusal !== undefined) throw new OperatorError(`view: ${refusal}`);
  const walk = tree.walk([...files], false).projectPackages(
    map.packages.map(({ directory }) => directory),
    map.packages.map(({ package: name }) => name),
  );
  const nameOf = (id: number) => map.packages[id]!.package;
  const packages = walk.packages.map(({ id, layer, takes, typeOnlyTakes }) => ({
    ...map.packages[id]!,
    layer,
    takes: takes.map(nameOf),
    ...(typeOnlyTakes.length === 0 ? {} : { typeOnlyTakes: typeOnlyTakes.map(nameOf) }),
  }));
  const startPackages = walk.startPackages.map(nameOf);
  return { ...map, packages, scope: { from: start, seeds: files.size, startPackages, files: walk.files, unresolved: walk.unresolved, unowned: walk.unowned } };
}
