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
 * --since` reads it: under the same configuration, and an untracked file as the
 * addition it is, every line charged. Nothing here writes: every git call runs
 * with `GIT_OPTIONAL_LOCKS=0`, so no index is refreshed in passing.
 */

// compass: variance-authority.reach

import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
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
}

/** One change read from git: its merge base with the mainline, the files it changed, and their old-side lines at that base. */
interface ReadChange extends ChangeRead {
  readonly base: string;
  /** Read in the worktree at this path, or at the commit `head` when absent. */
  readonly at?: string;
  readonly head: string;
}

/** Why a pull request was compared by the files its host lists. */
export type FilesOnly = 'head-not-held' | 'lines-unread';

/** What one other change shares with the asked one, each kind apart. */
export interface Sharing {
  readonly places: readonly UnmergedPlace[];
  /** Files both changed where no line is known to be changed by both, in code-unit order. */
  readonly files: readonly string[];
  /** Files both changed where either change is charged whole — a binary file, a mode change — so every line meets. */
  readonly whole: readonly string[];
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
}

const DIFF = ['diff', ...DIFF_UNDECORATED, '--no-renames', '-U0'];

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
 * An untracked file as the addition it is, every line charged, as `diffSince`
 * shows it; a binary or empty one has no line and is charged whole.
 */
function added(path: string, file: string): readonly LineRange[] {
  const text = readFileSync(join(path, file));
  if (text.length === 0 || text.subarray(0, 8000).includes(0)) return [];
  const count = text.toString('utf8').split('\n').length - (text.at(-1) === 0x0a ? 1 : 0);
  return [{ start: 1, end: count }];
}

/** A worktree's change: its diff from its merge base to its files on disk, untracked files included. */
function worktreeChange(path: string, head: string, mainline: string): ReadChange | undefined {
  const base = mergeBase(path, head, mainline);
  if (base === undefined) return undefined;
  const diff = git(path, [...DIFF, base]);
  const lines = new Map(changedLines(diff));
  // bound: the change's own new files — ignored files are excluded, so what is left is what the change adds
  for (const file of git(path, ['ls-files', '--others', '--exclude-standard', '--full-name', '-z']).split('\0')) {
    if (file !== '') lines.set(file, added(path, file));
  }
  return { base, at: path, head, lines, hunks: hunksByFile(diff) };
}

/** A commit's change from its merge base, or `undefined` when this clone does not hold the commit. */
function commitChange(root: string, head: string, mainline: string): ReadChange | undefined {
  const base = mergeBase(root, head, mainline);
  if (base === undefined) return undefined;
  const diff = git(root, [...DIFF, base, head]);
  return { base, head, lines: changedLines(diff), hunks: hunksByFile(diff) };
}

const filesOf = (change: ReadChange): ReadonlySet<string> => new Set(change.lines.keys());

/**
 * The other change's lines in `base`'s numbers: its own when it stands on
 * `base`, carried there when it does not. A file it added, or one git could
 * not carry, is absent: it has no line in `base` to meet.
 */
function linesAt(root: string, other: ReadChange, base: string): ReadonlyMap<string, readonly LineRange[]> {
  if (other.base === base) return other.lines;
  // The diff from `base` to the other change's tree, read where that tree is.
  const diff = other.at === undefined ? git(root, [...DIFF, base, other.head]) : git(other.at, [...DIFF, base]);
  return changeInRecord(diff, other);
}

/** Where two lists of ranges meet, merged and in order. */
function meeting(mine: readonly LineRange[], theirs: readonly LineRange[]): readonly LineRange[] {
  const met = mine.flatMap((one) => theirs.flatMap((other) => {
    const start = Math.max(one.start, other.start);
    const end = Math.min(one.end, other.end);
    return start <= end ? [{ start, end }] : [];
  })).sort((one, other) => one.start - other.start || one.end - other.end);
  const merged: { start: number; end: number }[] = [];
  for (const range of met) {
    const last = merged.at(-1);
    if (last !== undefined && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }
  return merged;
}

/**
 * What `mine` and another change share, given the other's files and, when they
 * were read, its lines in `mine`'s base numbers. A file either change charges
 * whole meets every line; a file with no lines to compare is shared by name.
 */
function sharingOf(mine: ReadChange, places: readonly UnmergedPlace[], theirs: ReadonlySet<string>, carried: ReadonlyMap<string, readonly LineRange[]> | undefined, filesOnly: FilesOnly | undefined): Sharing | undefined {
  const both = [...filesOf(mine)].filter((file) => theirs.has(file)).sort();
  if (both.length === 0) return undefined;
  const lines = new Map<string, readonly LineRange[]>();
  const whole: string[] = [];
  const files: string[] = [];
  for (const file of both) {
    const own = mine.lines.get(file)!;
    const other = carried?.get(file);
    if (other !== undefined && (own.length === 0 || other.length === 0)) whole.push(file);
    else {
      const met = other === undefined ? [] : meeting(own, other);
      if (met.length > 0) lines.set(file, met);
      else files.push(file);
    }
  }
  return { places, files, whole, lines, ...(filesOnly === undefined ? {} : { filesOnly }) };
}

/** The other change's files, and its lines carried to `mine`'s base, or the host's file list and why it stands in. */
function readAgainst(root: string, mine: ReadChange, read: Candidate['read'], listed: readonly string[]): { readonly theirs: ReadonlySet<string>; readonly carried?: ReadonlyMap<string, readonly LineRange[]>; readonly filesOnly?: FilesOnly } {
  if ('filesOnly' in read) return { theirs: new Set(listed), filesOnly: read.filesOnly };
  try {
    return { theirs: filesOf(read.change), carried: linesAt(root, read.change, mine.base) };
  } catch {
    // Only a pull request's commit can fail here; its host's file list stands in.
    return { theirs: new Set(listed), filesOnly: 'lines-unread' };
  }
}

/** A pull request's commit read, or why only its listed files can be. */
function pullChange(root: string, head: string, mainline: string): Candidate['read'] {
  if (!holdsCommit(root, head)) return { filesOnly: 'head-not-held' };
  try {
    const change = commitChange(root, head, mainline);
    return change === undefined ? { filesOnly: 'lines-unread' } : { change };
  } catch {
    return { filesOnly: 'lines-unread' };
  }
}

interface Candidate {
  readonly places: UnmergedPlace[];
  readonly read: { readonly change: ReadChange } | { readonly filesOnly: FilesOnly };
  readonly listed: readonly string[];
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
      change = undefined;
    }
    if (change === undefined) {
      unread.push(tree.path);
      continue;
    }
    const candidate: Candidate = { places: [{ kind: 'worktree', path: tree.path, ...(tree.branch === undefined ? {} : { branch: tree.branch }) }], read: { change }, listed: [] };
    // Each worktree holds its own change, edits included: a second one on the same commit is keyed by its path.
    byHead.set(byHead.has(tree.head) ? `${tree.head} ${tree.path}` : tree.head, candidate);
    if (tree.branch !== undefined) byBranch.set(tree.branch, candidate);
  }
  for (const pull of pullRequests) {
    // A pull request is a worktree's change when it points at that worktree's commit, or at its branch pushed earlier.
    if (pull.head === head || (ownBranch !== undefined && pull.branch === ownBranch)) continue;
    const place: UnmergedPlace = { kind: 'pull-request', number: pull.number, branch: pull.branch };
    const seen = byHead.get(pull.head) ?? byBranch.get(pull.branch);
    if (seen !== undefined) {
      seen.places.push(place);
      continue;
    }
    byHead.set(pull.head, { places: [place], read: pullChange(here, pull.head, mainline), listed: pull.files });
  }

  const sharing: Sharing[] = [];
  let apart = 0;
  for (const { places, read, listed } of byHead.values()) {
    if ('change' in read && filesOf(read.change).size === 0) continue;
    const against = readAgainst(here, mine, read, listed);
    const shared = sharingOf(mine, places, against.theirs, against.carried, against.filesOnly);
    if (shared === undefined) apart += 1;
    else sharing.push(shared);
  }
  return { mainline, base: mine.base, files: filesOf(mine).size, sharing, apart, unread };
}
