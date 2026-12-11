// compass: variance-authority.reach
/**
 * Where each part of a repository starts: the `entrypoints` key of the root
 * config, which `variance coverage --from <dir>` reads to know what `<dir>` is
 * made of ([`source-scope.ts`](../source-scope.ts)).
 *
 * Read here, beside `suites`, because both are the root file's, and the CLI's
 * config parser carries this reading rather than repeating it.
 */

import { nativePaths } from '../package-owner.js';
import { rootConfig } from './cache-layers.js';

/** Each declared directory, repository-relative, to the patterns its entry points match. */
export type Entrypoints = ReadonlyMap<string, readonly string[]>;

/** An `entrypoints` value the declaration's rules refuse, in the shape `SuitesError` has. */
export class EntrypointsError extends Error {
  constructor(
    readonly where: string,
    readonly field: string,
    readonly said: string,
  ) {
    super(`${where}: "${field}" ${said}`);
    this.name = 'EntrypointsError';
  }
}

/**
 * Check an `entrypoints` value. The rules are the addon's one reader's, so the
 * CLI, `coverage --from` and the code map refuse one value alike; this words
 * its refusal with the file it is in. A pattern is relative to the directory it
 * is declared under: `*` matches within one path segment, and `**` any number
 * of them.
 */
export function parseEntrypoints(value: unknown, where: string): Entrypoints {
  const read = nativePaths().readEntrypoints(JSON.stringify(value) ?? 'null');
  if (read.entrypoints === undefined || read.entrypoints === null) throw new EntrypointsError(where, read.field ?? 'entrypoints', read.said ?? 'is refused');
  return new Map(read.entrypoints.map(({ directory, patterns }) => [directory, patterns]));
}

/** The entry points the root config of `root`'s repository declares, or undefined when it declares none. */
export function declaredEntrypoints(root: string): Entrypoints | undefined {
  const config = rootConfig(root);
  if (config === undefined || config.value['entrypoints'] === undefined) return undefined;
  return parseEntrypoints(config.value['entrypoints'], config.file);
}

/** Repository-relative, without `./` or a trailing `/`; `''` for the root; undefined when it climbs out. */
export function directoryOf(path: string): string | undefined {
  return nativePaths().entrypointDirectory(path) ?? undefined;
}
