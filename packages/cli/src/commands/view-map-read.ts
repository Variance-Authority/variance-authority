// compass: variance-authority.reach.crossings
/** The code map kept beside the source index, as `variance view` puts it in its page. */

import { codeMapPage, packageFolders, packageLayers } from '@variance-authority/sense';
import { MOST, type ViewMap } from './view-map.js';

/** The areas of the top picture and of every one opened from it: an area drawn as packages still colours them by its own. */
function areasOf(root: string, area?: string): { id: string; name: string }[] {
  const rows = codeMapPage(root, area).answer?.page?.rows ?? [];
  return rows.flatMap(({ id, name, packages }) => [{ id, name }, ...(packages > MOST ? areasOf(root, id) : (codeMapPage(root, id).answer?.page?.rows ?? []).map((held) => ({ id: held.id, name: held.name })))]);
}

/** The map of the checkout at `root`, or why there is none: the record is drawn either way. */
export function viewMap(root: string): ViewMap {
  try {
    const layers = packageLayers(root);
    if (layers === undefined) return { unread: 'no code map is kept for this checkout; `variance index` makes one' };
    if (!layers.packages) return { unread: `there are no packages to draw: ${layers.unmade ?? 'the code map names none'}` };
    const read = packageFolders(root);
    const folders = new Map(read?.map((held) => [held.package, held.folders]));
    return {
      current: layers.current,
      areas: areasOf(root),
      roles: read?.find((held) => held.folders.length > 0)?.folders[0]!.counts.map(({ role }) => role) ?? [],
      packages: layers.packages.map((held) => {
        const own = folders.get(held.package);
        return {
          package: held.package,
          directory: held.directory,
          layer: held.layer,
          takes: held.takes,
          ...(held.area ? { area: held.area.id } : {}),
          ...(own === undefined ? {} : { folders: own.map(({ counts, ...folder }) => ({ ...folder, counts: counts.map(({ files }) => files) })) }),
        };
      }),
    };
  } catch (error) {
    return { unread: `the code map could not be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}
