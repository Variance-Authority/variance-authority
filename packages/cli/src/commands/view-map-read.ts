// compass: variance-authority.reach.relations
/** The code map kept beside the source index, as `variance view` puts it in its page. */

import { listedDirectories, type PlacedModules, type ViewMap } from '@variance-authority/report/map';
import { nearestDirectories, packageFolders, packageLayers } from '@variance-authority/sense';
import { openTestCoverage, RecordWithoutCoverage } from '@variance-authority/sense/test-selection';

/** The map of the checkout at `root`, or why there is none: the record is drawn either way. */
export function viewMap(root: string): ViewMap {
  try {
    const layers = packageLayers(root);
    if (layers === undefined) return { unread: 'no code map is kept for this checkout; `variance index` makes one' };
    const read = packageFolders(root);
    // A root that is the only package has no layers to fold, and still has folders.
    const packages = layers.packages ?? (read?.length === 1 ? [{ package: read[0]!.package, directory: '.', layer: 1, takes: [], area: undefined }] : undefined);
    if (packages === undefined) return { unread: `there are no packages to draw: ${layers.unmade ?? 'the code map names none'}` };
    const folders = new Map(read?.map((held) => [held.package, held.folders]));
    return {
      current: layers.current,
      areas: layers.areas,
      roles: read?.find((held) => held.folders.length > 0)?.folders[0]!.counts.map(({ role }) => role) ?? [],
      packages: packages.map((held) => {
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

/** A package's directory as the owner of a file spells it: the map writes the root as `.` or as nothing, an owner as `.`. */
export const ownerSpelled = (directory: string): string => (directory === '' ? '.' : directory);

/** Where in `map` each source file of `record` is; nothing where there is no map, or the record holds no source file. */
export function placedModules(map: ViewMap, record: Uint8Array): PlacedModules['under'] | undefined {
  if ('unread' in map) return undefined;
  try {
    const view = openTestCoverage(record);
    return [...nearestDirectories([...listedDirectories(map).keys()], view.dictionary(), view.modulePath.all())];
  } catch (error) {
    if (error instanceof RecordWithoutCoverage) return undefined;
    throw error;
  }
}
