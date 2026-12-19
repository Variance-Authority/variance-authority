/**
 * When each place work happens last moved, read from the dates git already
 * keeps, without reading any change: a worktree by its git directory, a remote
 * branch by the log of its tracking ref. Work that moved within the window is
 * active; an unmerged branch nobody moved is not somebody working.
 */

// compass: variance-authority.reach

import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gitRead as git } from './git-plain.js';
import { gitDirectoryNamed } from './git-pointer.js';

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

/** The git directory of the worktree at `path`: the one its `.git` file names, or its `.git` folder. */
export function gitDirectoryOf(path: string): string {
  return gitDirectoryNamed(path) ?? join(path, '.git');
}

/**
 * When the worktree at `path` last moved, in milliseconds: the newest of its
 * index, HEAD and HEAD's log, which a commit, a checkout, a stage or any git
 * command that refreshes the index writes, and of `changed`, the files its
 * reading found differ from its base, from its top level.
 */
export function worktreeMoved(path: string, changed: readonly string[] = []): number | undefined {
  const dir = gitDirectoryOf(path);
  return newest([join(dir, 'index'), join(dir, 'HEAD'), join(dir, 'logs', 'HEAD'), ...changed.map((file) => join(path, file))]);
}

/** As many bytes of names as one git command line takes here: Windows refuses one past 32,767 characters. */
const NAMES_PER_COMMAND = 16_000;

/**
 * The files among `scope`, from the top level, that differ in the worktree at
 * `path` from its HEAD, untracked ones included: git walks those paths alone,
 * never the worktree's whole tree.
 */
export function editsWithin(path: string, scope: readonly string[]): readonly string[] {
  const edits: string[] = [];
  // bound: the asked files, in command lines of at most NAMES_PER_COMMAND bytes
  for (let first = 0; first < scope.length; ) {
    let last = first;
    for (let bytes = 0; last < scope.length && (last === first || bytes + scope[last]!.length + 1 <= NAMES_PER_COMMAND); last += 1) bytes += scope[last]!.length + 1;
    const said = git(path, ['--literal-pathspecs', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--', ...scope.slice(first, last)]);
    edits.push(...said.split('\0').filter((entry) => entry.length > 3).map((entry) => entry.slice(3)));
    first = last;
  }
  return edits;
}

/**
 * The local branch each remote-tracking ref is the pushed copy of, keyed by
 * the ref's full name: where git pushes the branch, else the branch it
 * follows, else the same name on the remote git pushes to when nothing is
 * configured, `remote.pushDefault` or `origin`.
 */
export function pushedCopies(root: string): ReadonlyMap<string, string> {
  let unconfigured = 'origin';
  try {
    unconfigured = git(root, ['config', '--get', 'remote.pushDefault']).trim() || unconfigured;
  } catch {
    // Not set: git pushes an unconfigured branch to `origin`.
  }
  const copies = new Map<string, string>();
  // bound: the local branches, one line each
  for (const line of git(root, ['for-each-ref', '--format=%(refname:short)%00%(push)%00%(upstream)', 'refs/heads']).split('\n')) {
    const [branch, push, upstream] = line.split('\0');
    if (branch === undefined || branch === '') continue;
    copies.set(push || upstream || `refs/remotes/${unconfigured}/${branch}`, branch);
  }
  return copies;
}

/** A remote branch that moved within the window, and what dated it. */
export interface MovedBranch {
  /** As git names it short: `origin/topic`. */
  readonly ref: string;
  readonly remote: string;
  /** The branch on its remote: `topic`. */
  readonly branch: string;
  readonly head: string;
}

/** The remote branches of a clone, split by the window. */
export interface RemoteBranches {
  readonly moved: readonly MovedBranch[];
  /** Remote branches that did not move within the window. */
  readonly idle: number;
  /** Remote branches whose ref has no log, as those a clone wrote before any fetch: when they moved is not known, and they are not read. */
  readonly undated: number;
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
export function remoteBranches(root: string, since: number, gitDirectories: readonly string[], skipped: (branch: string) => boolean = () => false): RemoteBranches {
  const common = git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']).trim();
  // Each worktree keeps its own FETCH_HEAD: the last fetch is the newest of them.
  const fetchedAt = newest(gitDirectories.map((dir) => join(dir, 'FETCH_HEAD')));
  const fetched = fetchedAt === undefined ? {} : { fetched: fetchedAt };
  if (existsSync(join(common, 'reftable'))) return { moved: [], idle: 0, undated: 0, ...fetched, unread: 'this clone keeps its refs in reftable, whose logs are not read here' };
  // Longest first, so the ref `a/b/x` is the branch `x` of the remote `a/b`, not `b/x` of `a`.
  const remotes = git(root, ['remote']).split('\n').filter((name) => name !== '').sort((one, other) => other.length - one.length);
  const moved: MovedBranch[] = [];
  let idle = 0;
  let undated = 0;
  // bound: the remote-tracking refs, one line each; only those whose log moved within the window are read further
  for (const line of git(root, ['for-each-ref', '--format=%(refname)%00%(objectname)%00%(symref)', 'refs/remotes']).split('\n')) {
    const [name, head, symref] = line.split('\0');
    if (name === undefined || head === undefined || name === '' || (symref ?? '') !== '') continue;
    const ref = name.slice('refs/remotes/'.length);
    const remote = remotes.find((one) => ref.startsWith(`${one}/`));
    if (remote === undefined || skipped(ref.slice(remote.length + 1))) continue;
    const log = join(common, 'logs', name);
    const written = newest([log]);
    if (written === undefined) {
      undated += 1;
      continue;
    }
    const at = written >= since ? lastEntry(log) : written;
    if (at === undefined || at < since) {
      idle += 1;
      continue;
    }
    moved.push({ ref, remote, branch: ref.slice(remote.length + 1), head });
  }
  return { moved, idle, undated, ...fetched };
}
