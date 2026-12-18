// compass: variance-authority.reach.relations
/** The part of the Map a start point reaches through the indexed file graph. */

import { entryPoints, pathsOf, refusalFor } from '@variance-authority/mcp/tools';
import type { DrawnMap, ViewMap } from '@variance-authority/report/map';
import { packageOwner, sourceTreeOf } from '@variance-authority/sense';
import { OperatorError } from '../exit.js';

/** Project the file walk onto the packages the current code map names. */
export async function mapFrom(root: string, map: ViewMap, from: string): Promise<DrawnMap> {
  return (await openMapWalk(root, map))(from);
}

/** Keep the matching index and package catalogue for repeated scoped queries. */
export async function openMapWalk(root: string, map: ViewMap): Promise<(from: string | ReadonlySet<string>) => DrawnMap> {
  if ('unread' in map) throw new OperatorError(`view: ${map.unread}`);
  const tree = await sourceTreeOf(root);
  if (tree === null) throw new OperatorError('view: run `variance index` to prepare the source tree.');
  if (!map.current || tree.indexDigest == null || tree.indexDigest !== map.indexDigest) {
    throw new OperatorError('view: the source index moved after the code map was made. Run `variance index`.');
  }
  const catalogue = map.packages.map(({ directory, package: name, area }) => ({ directory, name, ...(area === undefined ? {} : { area }) }));
  return (from) => {
    let start: string;
    let seeds: string[];
    if (typeof from === 'string') {
      start = pathsOf(from)[0] ?? from;
      const { files, unmatched } = entryPoints([start], { root, entries: (path, width) => tree.entries(path, width) });
      const refusal = refusalFor(unmatched, root);
      if (refusal !== undefined) throw new OperatorError(`view: ${refusal}`);
      seeds = [...files];
    } else {
      start = 'Workspace members';
      // A member directory can hold an independently declared fixture package.
      const owner = packageOwner(catalogue.map(({ directory }) => directory));
      seeds = tree.paths(0, tree.size).filter((file) => from.has(owner(file) || '.'));
    }
    const walk = tree.walk(seeds, false).projectPackages(catalogue);
    const nameOf = (id: number) => map.packages[id]!.package;
    const packages = walk.packages.map(({ id, layer, takes, typeOnlyTakes }) => ({
      ...map.packages[id]!,
      layer,
      takes: takes.map(nameOf),
      ...(typeOnlyTakes.length === 0 ? {} : { typeOnlyTakes: typeOnlyTakes.map(nameOf) }),
    }));
    const scopedAreas = new Map(walk.areas.map((area) => [area.id, area]));
    const areas = map.areas.flatMap(({ id, name }) => {
      const area = scopedAreas.get(id);
      return area === undefined ? [] : [{ ...area, name }];
    });
    const startPackages = walk.startPackages.map(nameOf);
    return { ...map, packages, areas, scope: { from: start, seeds: seeds.length, startPackages, files: walk.files, unresolved: walk.unresolved, unowned: walk.unowned } };
  };
}
