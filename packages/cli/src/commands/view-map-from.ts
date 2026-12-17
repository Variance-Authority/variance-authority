// compass: variance-authority.reach.relations
/** The part of the Map a start point reaches through the indexed file graph. */

import { entryPoints, pathsOf, refusalFor } from '@variance-authority/mcp/tools';
import type { DrawnMap, ViewMap } from '@variance-authority/report/map';
import { sourceTreeOf } from '@variance-authority/sense';
import { OperatorError } from '../exit.js';

/** Project the file walk onto the packages the current code map names. */
export async function mapFrom(root: string, map: ViewMap, from: string): Promise<DrawnMap> {
  if ('unread' in map) throw new OperatorError(`view: ${map.unread}`);
  if (!map.current) throw new OperatorError('view: the source index moved after the code map was made. Run `variance index`.');
  const tree = await sourceTreeOf(root);
  if (tree === null) throw new OperatorError('view: run `variance index` to prepare the source tree.');
  const start = pathsOf(from)[0] ?? from;
  const { files, unmatched } = entryPoints([start], { root, entries: (path, width) => tree.entries(path, width) });
  const refusal = refusalFor(unmatched, root);
  if (refusal !== undefined) throw new OperatorError(`view: ${refusal}`);
  const walk = tree.walk([...files], false).projectPackages(map.packages.map(({ directory }) => directory));
  const packages = walk.packages.map(({ id, takes }) => ({
    ...map.packages[id]!,
    takes: takes.map((target) => map.packages[target]!.package),
  }));
  const byArea = new Map<string, number[]>();
  for (const { area, layer } of packages) {
    const parts = area?.split('.') ?? [];
    for (let depth = 1; depth <= parts.length; depth += 1) {
      const id = parts.slice(0, depth).join('.');
      let layers = byArea.get(id);
      if (layers === undefined) {
        layers = [];
        byArea.set(id, layers);
      }
      layers.push(layer);
    }
  }
  const areas = map.areas.flatMap((area) => {
    const layers = byArea.get(area.id);
    if (layers === undefined) return [];
    layers.sort((left, right) => left - right);
    return [{ ...area, packages: layers.length, low: layers[0]!, high: layers.at(-1)!, median: layers[Math.floor(layers.length / 2)]! }];
  });
  return { ...map, packages, areas, scope: { from: start, seeds: files.size, files: walk.files, unresolved: walk.unresolved, unowned: walk.unowned } };
}
