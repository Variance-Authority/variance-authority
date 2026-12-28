/** A complete patch supplied by the writer of an agent-owned checkout. */
// compass: variance-authority.reach

import { lstat, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { commitOf } from './commit.js';
import { changedLines, gitPaths } from './diff-lines.js';
import type { WorkingTreeChanges } from '../working-tree-changes.js';

export const AGENT_DIFF = 'VARIANCE_AUTHORITY_DIFF';

interface AgentDiff {
  readonly patch: string;
  readonly changes: WorkingTreeChanges;
}

/** Whether a resolved path is outside the checkout, including its root. */
export function outsideCheckout(root: string, file: string): boolean {
  const offset = relative(root, file);
  return offset === '..' || offset.startsWith(`..${sep}`) || isAbsolute(offset);
}

function agentPaths(patch: string): ReadonlySet<string> | undefined {
  const sections = patch.split(/^diff --git /mu);
  if (sections.shift()?.trim() !== '') return undefined;
  const paths = new Set<string>();
  for (const section of sections) {
    const header = section.split(/\r?\n/u, 1)[0]!;
    // Each section names the same path on both sides, with Git's standard prefixes.
    if (!/^("?)a\/(.+)\1 \1b\/\2\1$/u.test(header)) return undefined;
    if (/^(?:rename|copy) (?:from|to) /mu.test(section)) return undefined;
    const [path] = gitPaths(header);
    const changed = changedLines(`diff --git ${section}`);
    if (path === undefined || changed.size !== 1 || !changed.has(path)) return undefined;
    paths.add(path);
  }
  return paths;
}

/** The supplied patch applies only at the named commit in this checkout. */
export async function readAgentDiff(root: string, file: string, base: string | undefined): Promise<AgentDiff | undefined> {
  if (!isAbsolute(file) || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(base ?? '')) return undefined;
  try {
    const [checkout, path] = await Promise.all([realpath(root), realpath(file)]);
    if (!outsideCheckout(checkout, path) || await commitOf(checkout) !== base) return undefined;
    const patch = await readFile(path, 'utf8');
    const paths = agentPaths(patch);
    if (paths === undefined) return undefined;
    const changed: string[] = [];
    const gone: string[] = [];
    for (const name of paths) {
      if (isAbsolute(name) || name.includes('\0') || name.split('/').some((part) => part === '' || part === '.' || part === '..')) return undefined;
      const at = join(checkout, name);
      try {
        if (!(await lstat(at)).isFile() || await realpath(at) !== at) return undefined;
        changed.push(name);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return undefined;
        gone.push(name);
      }
    }
    return await commitOf(checkout) === base ? { patch, changes: { changed, gone } } : undefined;
  } catch {
    return undefined;
  }
}
