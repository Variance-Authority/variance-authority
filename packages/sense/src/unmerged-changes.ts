/**
 * What other unmerged work on this machine and in open pull requests changed,
 * set beside the change in this checkout: the files both touched, and the lines
 * both touched, in the numbers of this checkout's merge base with the mainline.
 *
 * Git owns every answer. Each change is its diff from its own merge base with
 * the mainline, a worktree's read to its files on disk, so uncommitted work
 * counts. Another change's lines are carried to this change's base through
 * `changeInRecord`, the reading `covering --since` places a change in a
 * record's numbers with: two branches cut at different points of the mainline
 * still meet on the line the mainline moved. A change is read as `covering
 * --since` reads it: under the same configuration, and an untracked file through
 * the same `git diff --no-index` from nothing. Nothing here writes: diffs are read through
 * plumbing, which leaves every index as it was.
 */

// compass: variance-authority.reach

import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { DIFF_UNDECORATED, GIT_PLAIN } from './git-plain.js';
import { changedLines, type LineRange } from './test-selection/diff-lines.js';
import { changeInRecord, hunksByFile, type ChangeRead } from './test-selection/placed.js';

/** Where a change was seen: a worktree of this repository, or an open pull request. */
export type UnmergedPlace =
  | { readonly kind: 'worktree'; readonly path: string; readonly branch?: string }
  | { readonly kind: 'pull-request'; readonly number: number; readonly branch: string };

/** An open pull request as its host lists it: the commit at its head and the paths it changes. */
export interface ListedPullRequest {
  readonly number: number;
  readonly branch: string;
  readonly head: string;
  readonly files: readonly string[];
  /** True when the head is on another repository, a fork: its branch name says nothing about a branch here. */
  readonly crossRepository?: boolean;
  /** True when the host listed only part of the files, so `files` may miss some. */
  readonly filesCut?: boolean;
  /** The branch it is to merge into, which the host lists `files` against. */
  readonly base?: string;
}

/** One change read from git: its merge base with the mainline, the files it changed, and their old-side lines at that base. */
interface ReadChange extends ChangeRead {
  readonly base: string;
  /** Read in the worktree at this path, or at the commit `head` when absent. */
  readonly at?: string;
  /** The worktree's untracked files, read as additions, by their path from its top level. */
  readonly untracked?: readonly string[];
  readonly head: string;
}

/** Why a pull request was compared by the files its host lists. */
export type FilesOnly = 'head-not-held' | 'lines-unread';

/** What one other change shares with the asked one, each kind apart. */
export interface Sharing {
  readonly places: readonly UnmergedPlace[];
  /** Files both changed where no line is known to be changed by both, in code-unit order. */
  readonly files: readonly string[];
  /** Files both changed on a common line, with those lines in the asked change's base numbers. */
  readonly lines: ReadonlyMap<string, readonly LineRange[]>;
  /** Present when only the files of this change could be compared: its head is not in this clone, or git could not read its lines. */
  readonly filesOnly?: FilesOnly;
}

/** The answer: what the asked change is, and every other change that shares something with it. */
export interface UnmergedChanges {
  readonly mainline: string;
  readonly base: string;
  readonly files: number;
  readonly sharing: readonly Sharing[];
  /** Other changes read that share nothing with the asked one. */
  readonly apart: number;
  /** Worktrees git lists that could not be read, by path. */
  readonly unread: readonly string[];
  /** Pull requests compared by a file list their host cut short, by number: they may share more than is said. */
  readonly filesCut: readonly number[];
  /** Pull requests compared by a file list against a branch that is not the mainline, with that branch. */
  readonly otherBase: readonly { readonly number: number; readonly base: string }[];
}

/**
 * Plumbing, not `git diff`: the porcelain writes the index it refreshed against
 * the working tree whatever `GIT_OPTIONAL_LOCKS` says, and `diff-index` reads
 * the files without writing anything. A file whose stat alone moved is no change.
 */
const SHOWN = ['-p', ...DIFF_UNDECORATED, '--no-renames', '-U0'];

/** From `base` to the working tree of the checkout git runs in. */
const toFiles = (base: string): readonly string[] => ['diff-index', ...SHOWN, base];

/** From `base` to the commit `head`. */
const toCommit = (base: string, head: string): readonly string[] => ['diff-tree', '-r', ...SHOWN, base, head];

function git(at: string, args: readonly string[]): string {
  return execFileSync('git', [...GIT_PLAIN, ...args], {
    cwd: at,
    encoding: 'utf8',
    maxBuffer: Infinity,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  });
}

function real(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/** The worktrees `git worktree list` names, bare ones and ones whose directory is gone apart. */
function worktreesOf(root: string): readonly { readonly path: string; readonly head: string; readonly branch?: string; readonly gone: boolean }[] {
  return git(root, ['worktree', 'list', '--porcelain', '-z']).split('\0\0').flatMap((block) => {
    const fields = block.split('\0').filter((field) => field !== '');
    const path = fields.find((field) => field.startsWith('worktree '))?.slice('worktree '.length);
    const head = fields.find((field) => field.startsWith('HEAD '))?.slice('HEAD '.length);
    if (path === undefined || head === undefined || fields.includes('bare')) return [];
    const branch = fields.find((field) => field.startsWith('branch refs/heads/'))?.slice('branch refs/heads/'.length);
    return [{ path, head, ...(branch === undefined ? {} : { branch }), gone: fields.some((field) => field.startsWith('prunable')) }];
  });
}

function mergeBase(at: string, head: string, mainline: string): string | undefined {
  try {
    return git(at, ['merge-base', head, mainline]).trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * An untracked file's diff from nothing, as `diffSince` asks git for it.
 * `--no-index` exits 1 when the sides differ, which they do; anything else —
 * a nested repository, a dangling link — is a file listed with no diff, and
 * `changedLines` charges it by name.
 */
function added(path: string, file: string): string {
  try {
    return git(path, ['diff', '--no-index', ...DIFF_UNDECORATED, '-U0', '--', '/dev/null', file]);
  } catch (error) {
    const failed = error as { readonly status?: unknown; readonly stdout?: unknown };
    if (failed.status === 1 && typeof failed.stdout === 'string' && failed.stdout !== '') return failed.stdout;
    return `diff --git a/${file} b/${file}\n`;
  }
}

/** A worktree's change: its diff from its merge base to its files on disk, untracked files included. */
function worktreeChange(path: string, head: string, mainline: string): ReadChange | undefined {
  const base = mergeBase(path, head, mainline);
  if (base === undefined) return undefined;
  // bound: the change's own new files — ignored files are excluded, so what is left is what the change adds
  const untracked = git(path, ['ls-files', '--others', '--exclude-standard', '--full-name', '-z']).split('\0').filter((file) => file !== '');
  const diff = [git(path, toFiles(base)), ...untracked.map((file) => added(path, file))].join('\n');
  return { base, at: path, head, untracked, lines: changedLines(diff), hunks: hunksByFile(diff) };
}

/** A commit's change from its merge base, or `undefined` when this clone does not hold the commit. */
function commitChange(root: string, head: string, mainline: string): ReadChange | undefined {
  const base = mergeBase(root, head, mainline);
  if (base === undefined) return undefined;
  const diff = git(root, toCommit(base, head));
  return { base, head, lines: changedLines(diff), hunks: hunksByFile(diff) };
}

const filesOf = (change: ReadChange): ReadonlySet<string> => new Set(change.lines.keys());

/**
 * The other change's lines in `base`'s numbers: its own when it stands on
 * `base`, carried there when it does not. Every file it lists stays, as
 * `changeInRecord` keeps it.
 */
function linesAt(root: string, other: ReadChange, base: string): ReadonlyMap<string, readonly LineRange[]> {
  if (other.base === base) return other.lines;
  // The diff from `base` to the other change's tree, read where that tree is.
  if (other.at === undefined) return changeInRecord(git(root, toCommit(base, other.head)), other);
  const at = other.at;
  const untracked = other.untracked ?? [];
  // An untracked file `base` already holds is no addition from there, and has no lines to carry: it is shared by name.
  // bound: the worktree's untracked files, named as pathspecs, which the change itself added
  const held = new Set(untracked.length === 0 ? [] : git(at, ['ls-tree', '--name-only', '-z', base, ...untracked]).split('\0').filter((file) => file !== ''));
  const diff = [git(at, toFiles(base)), ...untracked.filter((file) => !held.has(file)).map((file) => added(at, file))].join('\n');
  const carried = new Map(changeInRecord(diff, other));
  for (const file of held) carried.delete(file);
  return carried;
}

/**
 * Where two lists of ranges meet, merged and in order: the lines both hold, and
 * where two ranges only touch, the two touching lines — git's merge conflicts
 * on changes to adjacent lines as on the same ones.
 */
function meeting(mine: readonly LineRange[], theirs: readonly LineRange[]): readonly LineRange[] {
  const met = mine.flatMap((one) => theirs.flatMap((other) => {
    const start = Math.max(one.start, other.start);
    const end = Math.min(one.end, other.end);
    if (start <= end) return [{ start, end }];
    return start === end + 1 ? [{ start: end, end: start }] : [];
  }));
  return merged(met);
}

/** Ranges in order, those that overlap or touch made one. */
function merged(ranges: readonly LineRange[]): readonly LineRange[] {
  const out: { start: number; end: number }[] = [];
  for (const range of [...ranges].sort((one, other) => one.start - other.start || one.end - other.end)) {
    const last = out.at(-1);
    if (last !== undefined && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
    else out.push({ ...range });
  }
  return out;
}

/** What one change shares by either of two readings of it: a worktree's, and its pull request's own commit. */
function joined(one: Sharing | undefined, other: Sharing | undefined): Sharing | undefined {
  if (one === undefined || other === undefined) return one ?? other;
  const files = [...new Set([...one.files, ...one.lines.keys(), ...other.files, ...other.lines.keys()])].sort();
  const lines = new Map(files.flatMap((file) => {
    const ranges = [...(one.lines.get(file) ?? []), ...(other.lines.get(file) ?? [])];
    return ranges.length === 0 ? [] : [[file, merged(ranges)] as const];
  }));
  const filesOnly = other.filesOnly ?? one.filesOnly;
  return { places: one.places, files: files.filter((file) => !lines.has(file)), lines, ...(filesOnly === undefined ? {} : { filesOnly }) };
}

/**
 * What `mine` and another change share, given the other's files and, when they
 * were read, its lines in `mine`'s base numbers. A file with no line in common
 * is shared by name.
 */
function sharingOf(mine: ReadChange, places: readonly UnmergedPlace[], theirs: ReadonlySet<string>, carried: ReadonlyMap<string, readonly LineRange[]> | undefined, filesOnly: FilesOnly | undefined): Sharing | undefined {
  const both = [...filesOf(mine)].filter((file) => theirs.has(file)).sort();
  if (both.length === 0) return undefined;
  const lines = new Map<string, readonly LineRange[]>();
  const files: string[] = [];
  for (const file of both) {
    const own = mine.lines.get(file)!;
    const other = carried?.get(file);
    const met = other === undefined ? [] : meeting(own, other);
    if (met.length > 0) lines.set(file, met);
    else files.push(file);
  }
  return { places, files, lines, ...(filesOnly === undefined ? {} : { filesOnly }) };
}

/** The other change's files, and its lines carried to `mine`'s base, or the host's file list and why it stands in. */
function readAgainst(root: string, mine: ReadChange, read: Candidate['read'], listed: readonly string[]): { readonly theirs: ReadonlySet<string>; readonly carried?: ReadonlyMap<string, readonly LineRange[]>; readonly filesOnly?: FilesOnly } {
  if ('filesOnly' in read) return { theirs: new Set(listed), filesOnly: read.filesOnly };
  return { theirs: filesOf(read.change), carried: linesAt(root, read.change, mine.base) };
}

/** A pull request's commit read, or why only its listed files can be. */
function pullChange(root: string, head: string, mainline: string): Candidate['read'] {
  if (!holdsCommit(root, head)) return { filesOnly: 'head-not-held' };
  const change = commitChange(root, head, mainline);
  return change === undefined ? { filesOnly: 'lines-unread' } : { change };
}

interface Candidate {
  readonly places: UnmergedPlace[];
  readonly read: { readonly change: ReadChange } | { readonly filesOnly: FilesOnly };
  /** The pull request as its host lists it, when the change is one. */
  readonly pull?: ListedPullRequest;
  /**
   * The pull requests that joined this change, each read on its own commit and
   * by its own file list: a worktree may have undone part of one, or moved past
   * it, and each stays open.
   */
  readonly pulled: Omit<Candidate, 'places' | 'pulled'>[];
}

/** Whether a branch name is the mainline's: the local branch `mainline` resolves to, or a remote's copy of it. */
function mainlineBranch(root: string, mainline: string): (branch: string) => boolean {
  const named = git(root, ['rev-parse', '--symbolic-full-name', mainline]).trim();
  // `refs/remotes/origin/HEAD` names a branch through a symbolic ref; anything else is that ref.
  let full = named;
  try {
    full = git(root, ['symbolic-ref', '--quiet', named]).trim();
  } catch {
    // Not a symbolic ref: `named` is the branch.
  }
  const remotes = git(root, ['remote']).split('\n').filter((remote) => remote !== '');
  return (branch) => full === `refs/heads/${branch}` || remotes.some((remote) => full === `refs/remotes/${remote}/${branch}`);
}

/** Whether the clone at `root` holds `commit`. */
export function holdsCommit(root: string, commit: string): boolean {
  try {
    git(root, ['cat-file', '-e', `${commit}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Every other worktree of the repository at `root`, and every pull request in
 * `pullRequests`, set beside the change in the checkout at `root`. A pull
 * request whose head is a worktree's is that worktree's change, seen twice; one
 * whose head is this checkout's is this change. `mainline` is a ref git reads,
 * such as `refs/remotes/origin/HEAD`.
 */
export function unmergedChanges(root: string, mainline: string, pullRequests: readonly ListedPullRequest[] = []): UnmergedChanges {
  const here = real(git(root, ['rev-parse', '--show-toplevel']).trim());
  const head = git(here, ['rev-parse', 'HEAD']).trim();
  const mine = worktreeChange(here, head, mainline);
  if (mine === undefined) throw new Error(`\`${mainline}\` and this checkout's HEAD share no history`);

  const trees = worktreesOf(here);
  const ownBranch = trees.find((tree) => real(tree.path) === here)?.branch;
  const byHead = new Map<string, Candidate>();
  const byBranch = new Map<string, Candidate>();
  const unread: string[] = [];
  for (const tree of trees) {
    if (real(tree.path) === here) continue;
    if (tree.gone) {
      unread.push(tree.path);
      continue;
    }
    let change: ReadChange | undefined;
    try {
      change = worktreeChange(tree.path, tree.head, mainline);
    } catch {
      // Its index or objects git cannot read: the others still answer.
      change = undefined;
    }
    if (change === undefined) {
      unread.push(tree.path);
      continue;
    }
    const candidate: Candidate = { places: [{ kind: 'worktree', path: tree.path, ...(tree.branch === undefined ? {} : { branch: tree.branch }) }], read: { change }, pulled: [] };
    // Each worktree holds its own change, edits included: a second one on the same commit is keyed by its path.
    byHead.set(byHead.has(tree.head) ? `${tree.head} ${tree.path}` : tree.head, candidate);
    if (tree.branch !== undefined) byBranch.set(tree.branch, candidate);
  }
  const commits = new Map<string, Candidate['read']>();
  for (const pull of pullRequests) {
    // A pull request is a worktree's change when, from this repository, it is on that worktree's branch, pushed then or earlier,
    // and otherwise when it points at that worktree's commit: worktrees cut at one commit differ by their edits, and the branch tells them apart.
    const sameRepository = pull.crossRepository !== true;
    const named = sameRepository ? byBranch.get(pull.branch) : undefined;
    if (named === undefined && (pull.head === head || (sameRepository && ownBranch !== undefined && pull.branch === ownBranch))) continue;
    const place: UnmergedPlace = { kind: 'pull-request', number: pull.number, branch: pull.branch };
    const read = commits.get(pull.head) ?? pullChange(here, pull.head, mainline);
    commits.set(pull.head, read);
    const seen = named ?? byHead.get(pull.head);
    if (seen === undefined) byHead.set(pull.head, { places: [place], read, pull, pulled: [] });
    else {
      seen.places.push(place);
      seen.pulled.push({ read, pull });
    }
  }

  const sharing: Sharing[] = [];
  const filesCut: number[] = [];
  const otherBase: { number: number; base: string }[] = [];
  const isMainline = mainlineBranch(here, mainline);
  let apart = 0;
  for (const candidate of byHead.values()) {
    const readings = [candidate, ...candidate.pulled]
      .filter(({ read }) => !('change' in read) || filesOf(read.change).size > 0);
    if (readings.length === 0) continue;
    let shared: Sharing | undefined;
    for (const { read, pull } of readings) {
      const against = readAgainst(here, mine, read, pull?.files ?? []);
      if (against.filesOnly !== undefined && pull !== undefined) {
        if (pull.filesCut === true) filesCut.push(pull.number);
        if (pull.base !== undefined && !isMainline(pull.base)) otherBase.push({ number: pull.number, base: pull.base });
      }
      shared = joined(shared, sharingOf(mine, candidate.places, against.theirs, against.carried, against.filesOnly));
    }
    if (shared === undefined) apart += 1;
    else sharing.push(shared);
  }
  return { mainline, base: mine.base, files: filesOf(mine).size, sharing, apart, unread, filesCut, otherBase };
}
