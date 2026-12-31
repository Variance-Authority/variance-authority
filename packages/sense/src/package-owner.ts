// compass: variance-authority.reach.relations

import { native, nativeRefusal } from './addon.js';

/** What one path says under a listed package set and the extensions source is written in. */
export interface PathKind {
  /** The deepest listed package holding it, or `.` when none does. */
  readonly owner: string;
  /** Its package, or its top folder when it is in none: `.` for a file at the root. */
  readonly tree: string;
  /** Named as a test, or with the tests, read from inside its package. */
  readonly test: boolean;
  /** One of the source extensions, and no test. */
  readonly source: boolean;
}

/** The trees of a checkout that hold source, or what git said when it could not list them. */
export interface SourceTrees {
  readonly trees: readonly string[];
  /** What the addon ran and what git said; then there are no trees. */
  readonly refused?: string | null;
}

/** The addon's reading of paths under one listed package set: `source_trees.rs`. */
export interface PathKinds {
  owner(file: string): string;
  /** Per file, in order: what the caller asked, never every file of the checkout. */
  of(files: string[]): PathKind[];
  /** The trees of the files `HEAD` holds under `root` that hold source; only the trees cross. */
  sourceTrees(root: string): SourceTrees;
}

export interface NativePaths {
  /** Of `paths`, which Git lists, the readable ones below `dirs`: `seed.rs`. */
  seedPaths(root: string, dirs: string[], paths: string[]): string[];
  /**
   * Where `absolute` sits in the repository, or `null` outside it and under a directory a scan declines: `repo_path.rs`.
   * A file under a `build/` needs `listed`, the caller's listing, to hold it.
   */
  repositoryPath(root: string, absolute: string, listed?: (file: string) => boolean): string | null;
  /**
   * Where each source `file` imports from lands: a repository path, an absolute path outside it, or `''`.
   * `listed` says whether the caller's graph holds a file, which a landing under a tracked `build/` needs; `tsconfig`, the one the scan that built it resolved under ([`typescript.ts`](./typescript.ts)).
   */
  resolveSources(root: string, file: string, sources: string[], listed?: (file: string) => boolean, tsconfig?: string | false, conditionNames?: string[]): string[];
  pathKinds(packages: string[], extensions: string[]): PathKinds;
  testPathPatterns(): { readonly named: string; readonly withTheTests: string };
  /** The regular expression an `entrypoints` pattern spells, anchored at both ends. */
  entrypointGlob(pattern: string): string;
  /** The root config's `entrypoints`, given as JSON, read by the addon's one reader: the declaration in the order written, or the field it refuses and why. */
  readEntrypoints(json: string): { readonly entrypoints?: readonly { readonly directory: string; readonly patterns: string[] }[]; readonly field?: string; readonly said?: string };
  /** The root config's `conventions`, given as JSON, read by the addon's one reader: the names it turns off, or the field it refuses and why. */
  readConventions(json: string): { readonly off?: readonly string[]; readonly field?: string; readonly said?: string };
  /** A path as `entrypoints` names a directory: repository-relative, `''` for the root; absent when it climbs out. */
  entrypointDirectory(path: string): string | null | undefined;
  /** Per pattern, the positions among `files` it starts at under `directory`, tests included. */
  entrypointStarts(directory: string, patterns: readonly string[], files: readonly string[]): number[][];
}

/** The addon's path rules, or a refusal that says why it cannot answer. */
export function nativePaths(): NativePaths {
  const addon = native();
  if (addon === undefined) throw new Error(`a path is read by the native scanner: ${nativeRefusal() ?? 'it is unavailable'}`);
  return addon;
}

/**
 * How paths read under `packages`, a package here a listed one: a manifest no
 * workspace pattern lists is part of the listed package around it. A file is
 * source when it has one of `extensions` and is no test.
 */
export function pathKinds(packages: Iterable<string>, extensions: Iterable<string>): PathKinds {
  return nativePaths().pathKinds([...packages], [...extensions]);
}

/**
 * The package a file is in: the deepest of `packages` that holds it, so a
 * package nested in another owns its own files, or `.` when none does. The
 * rule is the addon's, which `containment` reads every file `HEAD` holds by.
 */
export function packageOwner(packages: readonly string[]): (file: string) => string {
  const kinds = pathKinds(packages, []);
  return (file) => kinds.owner(file);
}
