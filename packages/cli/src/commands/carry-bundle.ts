/**
 * The commits kept records name that no remote holds, kept beside them.
 *
 * A workflow that merges a pull request's head itself, as `carry merge` does,
 * runs on a merge no remote holds, and the record it keeps names that merge.
 * A later clone cannot fetch it by name, so `keep` writes it to a git bundle
 * beside the records, with every commit it needs that the mainline does not
 * hold, and `take` reads the bundle before it asks the remote for the rest.
 * The bundle stands on the mainline's commits alone: a clone that checked out
 * another tree and fetches files as it reads them, as CI's does, may hold no
 * file of the mainline's, so no object in it is stored as a change of one.
 */

// compass: variance-authority.retention

import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, openSync, writeSync } from 'node:fs';
import { readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { namedCommits } from '@variance-authority/sense/commit-runs';
import { holdsCommit } from '@variance-authority/sense/branches';

/** The file beside the records that holds the commits no remote holds. */
export const BUNDLE = 'commits.bundle';

export interface KeptCommits {
  /** The commits written to the bundle. */
  readonly bundled: readonly string[];
  /** Why nothing was bundled, when a mainline to bundle against could not be had. */
  readonly unbundled?: string;
}

/** What git said, trimmed; throws when it fails. */
export const git = (root: string, ...args: string[]): string =>
  execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** Whether git succeeded. */
export const succeeds = (root: string, ...args: string[]): boolean => {
  try {
    execFileSync('git', args, { cwd: root, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

/**
 * Write `<dir>/commits.bundle` holding every commit the records under `dir`
 * name that `mainline` does not hold, with what they need beyond it. With no
 * `mainline`, or one this clone lacks, nothing is bundled: every clone holds the
 * mainline, and without it the bundle would carry the whole history. Each
 * commit is named `refs/carried/<n>` in it, and every object it holds is whole
 * or a change of another it holds: `git bundle create` would store a file as a
 * change of the mainline's copy, which a clone may lack and may not fetch.
 */
export async function keepCommits(root: string, dir: string, mainline: string | undefined): Promise<KeptCommits> {
  const named = new Set<string>();
  for (const suite of (await readdir(dir, { withFileTypes: true })).filter((entry) => entry.isDirectory())) {
    for (const commit of (await namedCommits(join(dir, suite.name, 'coverage.bin'))) ?? []) named.add(commit);
  }
  // A commit this clone lacks cannot be kept: `take` leaves the suites standing on it.
  const held = [...named].filter((commit) => holdsCommit(root, commit));
  await rm(join(dir, BUNDLE), { force: true });
  if (held.length === 0) return { bundled: [] };
  if (mainline === undefined) return { bundled: [], unbundled: 'no mainline is named, so nothing marks which commits every clone holds' };
  if (!succeeds(root, 'rev-parse', '--verify', '--quiet', `${mainline}^{commit}`)) {
    return { bundled: [], unbundled: `this clone has no ${mainline}, the mainline every clone holds` };
  }
  const bundled = held.filter((commit) => !succeeds(root, 'merge-base', '--is-ancestor', commit, mainline)).sort();
  if (bundled.length === 0) return { bundled };
  // A v2 bundle: the commits it stands on, the commits it names, a blank line, then a pack without `--thin`.
  const standing = git(root, 'rev-list', '--boundary', ...bundled, '--not', mainline)
    .split('\n')
    .flatMap((line) => (line.startsWith('-') ? [line.slice(1)] : []));
  const header = ['# v2 git bundle', ...standing.map((commit) => `-${commit}`), ...bundled.map((commit, index) => `${commit} refs/carried/${String(index)}`), '', ''];
  const file = openSync(join(dir, BUNDLE), 'w');
  try {
    writeSync(file, header.join('\n'));
    execFileSync('git', ['pack-objects', '--stdout', '--revs', '--delta-base-offset', '--quiet'], {
      cwd: root,
      input: `${bundled.join('\n')}\n^${mainline}\n`,
      stdio: ['pipe', file, 'pipe'],
    });
  } finally {
    closeSync(file);
  }
  return { bundled };
}

/**
 * Fetch the commits `<dir>/commits.bundle` holds into the clone at `root`, each
 * head by name into `FETCH_HEAD` alone: the commits are wanted, not the refs
 * that named them. Absent when it read, or none was kept; otherwise why not, in
 * git's words, and the suites standing on those commits are left.
 */
export function takeCommits(root: string, dir: string): string | undefined {
  const bundle = join(dir, BUNDLE);
  if (!existsSync(bundle)) return undefined;
  try {
    const heads = git(root, 'bundle', 'list-heads', bundle)
      .split('\n')
      .map((line) => line.split(' ')[1])
      .filter((ref): ref is string => ref !== undefined);
    git(root, 'fetch', '--quiet', '--no-tags', bundle, ...heads);
    return undefined;
  } catch (error) {
    const said = (error as { stderr?: unknown }).stderr;
    return `${bundle} did not read: ${String(said ?? error).trim()}`;
  }
}
