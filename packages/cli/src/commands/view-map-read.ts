// compass: variance-authority.reach.relations
/** The code map kept beside the source index, as `variance view` puts it in its page. */

import { listedDirectories, type DrawnMap, type PlacedModules, type ViewMap } from '@variance-authority/report/map';
import { nearestDirectories, packageFolders, packageLayers } from '@variance-authority/sense/code-map';
import { packageOwner } from '@variance-authority/sense/packages';
import { openTestCoverage, RecordWithoutCoverage } from '@variance-authority/sense/record';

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
      ...(layers.indexDigest === undefined ? {} : { indexDigest: layers.indexDigest }),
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

/** Which of `files`, spelled from the checkout's root, each package of `map` holds, by its directory and in the map's order; and how many none does. */
export function filesHeld(map: DrawnMap, files: readonly string[]): { readonly held: ReadonlyMap<string, readonly string[]>; readonly outside: number } {
  const ownerOf = packageOwner(map.packages.map(({ directory }) => directory));
  // A file above the root is in none of the map's packages: the owner would name the root one.
  const inside = files.filter((file) => !file.startsWith('../')).map((file) => ({ file, owner: ownerOf(file) }));
  const held = new Map(map.packages.flatMap(({ directory }) => {
    const own = inside.flatMap(({ file, owner }) => (owner === ownerSpelled(directory) ? [file] : []));
    return own.length === 0 ? [] : [[directory, own] as const];
  }));
  return { held, outside: files.length - [...held.values()].reduce((sum, own) => sum + own.length, 0) };
}

/** Where in `map` each recorded source file is, using its owner in the full map before applying a scope. */
export function placedModules(map: ViewMap, record: Uint8Array, whole: ViewMap): PlacedModules['under'] | undefined {
  if ('unread' in map || 'unread' in whole) return undefined;
  try {
    const view = openTestCoverage(record);
    return placedIn(map, whole, view.dictionary(), view.modulePath.all());
  } catch (error) {
    if (error instanceof RecordWithoutCoverage) return undefined;
    throw error;
  }
}

/** {@link placedModules} for source files named by path. */
export function placedPaths(map: ViewMap, paths: readonly string[], whole: ViewMap): PlacedModules['under'] | undefined {
  if ('unread' in map || 'unread' in whole) return undefined;
  const written = paths.map((path) => Buffer.from(path));
  const offsets = new Uint32Array(paths.length + 1);
  written.forEach((path, at) => (offsets[at + 1] = offsets[at]! + path.length));
  return placedIn(map, whole, { blob: Buffer.concat(written), offsets }, Uint32Array.from(paths, (_, at) => at));
}

function placedIn(map: DrawnMap, whole: DrawnMap, held: { readonly blob: Uint8Array; readonly offsets: Uint32Array }, paths: Uint32Array): PlacedModules['under'] {
  const directories = [...listedDirectories(whole).keys()];
  const visible = new Map([...listedDirectories(map).keys()].map((directory, at) => [directory, at]));
  return Array.from(nearestDirectories(directories, held, paths), (at) => at < 0 ? -1 : visible.get(directories[at]!) ?? -1);
}
