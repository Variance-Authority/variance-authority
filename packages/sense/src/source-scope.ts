// compass: variance-authority.reach.source-index
/**
 * How one part of a repository is named: a directory spelt from the root, and
 * the glob rules its declared entry points are written in. Which files the part
 * is made of, and how big each is, is the source tree's to list
 * (`SourceTree.listScope`, `native/src/source_query_scope_listing.rs`).
 */

import { nativePaths } from './package-owner.js';
import { directoryOf } from './test-selection/entrypoints.js';

/** `from` spelt from the repository root, `''` for the root; refused when it climbs out. */
export function scopeDirectory(from: string): string {
  const dir = directoryOf(from);
  if (dir === undefined) throw new Error(`"${from}" is not a directory inside the repository`);
  return dir;
}

/** Whether `path` matches `pattern`, under the rules `entrypoints` are written in. */
export function matchesGlob(pattern: string, path: string): boolean {
  return globOf(pattern).test(path);
}

const globs = new Map<string, RegExp>();

// The pattern is spelled once, in the addon's `entrypoints.rs`.
function globOf(pattern: string): RegExp {
  let glob = globs.get(pattern);
  if (glob === undefined) {
    glob = new RegExp(nativePaths().entrypointGlob(pattern), 'u');
    globs.set(pattern, glob);
  }
  return glob;
}
