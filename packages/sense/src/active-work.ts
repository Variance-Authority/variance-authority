/**
 * When each place work happens last moved, read from the dates git already
 * keeps, without reading any change: a worktree by its git directory, a remote
 * branch by the log of its tracking ref. Work that moved within the window is
 * active; an unmerged branch nobody moved is not somebody working.
 */

// compass: variance-authority.reach

import { existsSync, readFileSync, statSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { gitRead as git } from './git-plain.js';

/** The newest modification time of `files`, in milliseconds; undefined when none exists. */
function newest(files: readonly string[]): number | undefined {
  let latest: number | undefined;
  for (const file of files) {
    try {
      const at = statSync(file).mtimeMs;
      if (latest === undefined || at > latest) latest = at;
    } catch {
      // Absent: it dates nothing.
    }
  }
  return latest;
}

/** The git directory of the worktree at `path`: its `.git` folder, or the one its `.git` file names. */
function gitDirOf(path: string): string {
  const dot = join(path, '.git');
  try {
    const named = /^gitdir: (.*)$/mu.exec(readFileSync(dot, 'utf8'))?.[1];
    if (named !== undefined) return isAbsolute(named) ? named : resolve(path, named);
  } catch {
    // A folder, not a file: it is the git directory.
  }
  return dot;
}

/**
 * When the worktree at `path` last moved, in milliseconds: the newest of its
 * index, HEAD and HEAD's log, which a commit, a checkout, a stage or any git
 * command that refreshes the index writes. An edit no git command has looked
 * at yet does not move them.
 */
export function worktreeMoved(path: string): number | undefined {
  const dir = gitDirOf(path);
  return newest([join(dir, 'index'), join(dir, 'HEAD'), join(dir, 'logs', 'HEAD')]);
}

/** A remote branch that moved within the window, and what dated it. */
export interface MovedBranch {
  /** As git names it short: `origin/topic`. */
  readonly ref: string;
  readonly remote: string;
  /** The branch on its remote: `topic`. */
  readonly branch: string;
  readonly head: string;
  /** `fetch` when a fetch's entry in the ref's log dated it; `commit` when the ref has no log, as one a clone wrote, and its tip's committer date did. */
  readonly dated: 'fetch' | 'commit';
}

/** The remote branches of a clone, split by the window. */
export interface RemoteBranches {
  readonly moved: readonly MovedBranch[];
  /** Remote branches that did not move within the window. */
  readonly idle: number;
  /** When this clone last fetched, in milliseconds: a remote branch is seen only as fresh as that. */
  readonly fetched?: number;
  /** Why no remote branch was read, when none could be. */
  readonly unread?: string;
}

/** The time in milliseconds of the last entry of a ref's log, as git writes one: `<old> <new> <who> <seconds> <zone>\t<message>`. */
function lastEntry(log: string): number | undefined {
  const lines = readFileSync(log, 'utf8').trimEnd().split('\n');
  const seconds = / (\d+) [+-]\d{4}\t/u.exec(lines.at(-1) ?? '')?.[1];
  return seconds === undefined ? undefined : Number(seconds) * 1000;
}

/**
 * The remote branches of the clone at `root` that moved since `since`, in
 * milliseconds, but those `skipped` names by their branch, as the mainline:
 * one listing of the refs, and one stat of each ref's log, read only when the
 * log was written within the window.
 */
export function remoteBranches(root: string, since: number, skipped: (branch: string) => boolean = () => false): RemoteBranches {
  const common = git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
  const fetchedAt = newest([join(common, 'FETCH_HEAD')]);
  const fetched = fetchedAt === undefined ? {} : { fetched: fetchedAt };
  if (existsSync(join(common, 'reftable'))) return { moved: [], idle: 0, ...fetched, unread: 'this clone keeps its refs in reftable, whose logs are not read here' };
  const remotes = new Set(git(root, ['remote']).split('\n').filter((name) => name !== ''));
  const moved: MovedBranch[] = [];
  let idle = 0;
  // bound: the remote-tracking refs, one line each; only those whose log moved within the window are read further
  for (const line of git(root, ['for-each-ref', '--format=%(refname)%00%(objectname)%00%(committerdate:unix)%00%(symref)', 'refs/remotes']).split('\n')) {
    const [name, head, committed, symref] = line.split('\0');
    if (name === undefined || head === undefined || name === '' || (symref ?? '') !== '') continue;
    const ref = name.slice('refs/remotes/'.length);
    const remote = [...remotes].find((one) => ref.startsWith(`${one}/`));
    if (remote === undefined || skipped(ref.slice(remote.length + 1))) continue;
    const log = join(common, 'logs', name);
    const written = newest([log]);
    const at = written === undefined ? Number(committed) * 1000 : written >= since ? lastEntry(log) : written;
    if (at === undefined || at < since) {
      idle += 1;
      continue;
    }
    moved.push({ ref, remote, branch: ref.slice(remote.length + 1), head, dated: written === undefined ? 'commit' : 'fetch' });
  }
  return { moved, idle, ...fetched };
}
