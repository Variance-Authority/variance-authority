/**
 * The git directory a linked worktree's `.git` file points at: `gitdir: <path>`,
 * as `git worktree add` writes it. One reader for every caller that finds a
 * worktree's git files without starting git.
 */

// compass: variance-authority.reach

import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

/** The git directory the `.git` file of `checkout` names; undefined when `.git` is a folder, absent, or names none. */
export function gitDirectoryNamed(checkout: string): string | undefined {
  let pointer: string;
  try {
    pointer = readFileSync(resolve(checkout, '.git'), 'utf8');
  } catch {
    return undefined;
  }
  const named = /^gitdir:\s*(.+?)\s*$/mu.exec(pointer)?.[1];
  if (named === undefined) return undefined;
  return isAbsolute(named) ? resolve(named) : resolve(checkout, named);
}
