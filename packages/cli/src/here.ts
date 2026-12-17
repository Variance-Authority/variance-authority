import { isAbsolute, relative } from 'node:path';

/**
 * A path said the way the reader would type it from where they are standing:
 * `from`, or the directory this process runs in. It opens from there, survives
 * being copied into a note, and does not say whose checkout it was.
 *
 * Absolute is kept for anything outside, such as a cache in a home directory: a
 * climb through `..` is not something a reader can act on.
 */
export function said(path: string, from: string = process.cwd()): string {
  const near = relative(from, path);
  return near === '' || near.startsWith('..') || isAbsolute(near) ? path : near;
}
