// compass: variance-authority.reach.crossings
/** The code map kept beside the source index, as `variance view` puts it in its page. */

import { codeMapPage, packageLayers, packageRoles } from '@variance-authority/sense';
import type { ViewMap } from './view-map.js';

/** The packages of the checkout at `root`, or why there is no map of them: the record is drawn either way. */
export function viewMap(root: string): ViewMap {
  try {
    const layers = packageLayers(root);
    if (layers === undefined) return { unread: 'no code map is kept for this checkout; `variance index` makes one' };
    if (!layers.packages) return { unread: `there are no packages to draw: ${layers.unmade ?? 'the code map names none'}` };
    const roles = new Map(packageRoles(root)?.map((held) => [held.package, held.counts]));
    return {
      current: layers.current,
      areas: (codeMapPage(root).answer?.page?.rows ?? []).map(({ id, name }) => ({ id, name })),
      packages: layers.packages.map((held) => {
        const counts = roles.get(held.package);
        return {
          package: held.package,
          directory: held.directory,
          layer: held.layer,
          takes: held.takes,
          ...(held.area ? { area: held.area.id } : {}),
          ...(counts === undefined ? {} : { roles: counts }),
        };
      }),
    };
  } catch (error) {
    return { unread: `the code map could not be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}
