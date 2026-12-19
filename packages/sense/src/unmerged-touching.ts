/**
 * The unmerged work that touches this checkout's change, for `view --concurrent`.
 *
 * It asks by the change rather than reading everyone's: the packages this
 * checkout edits are the scope, each other worktree is read within it alone,
 * and one walk of the commits the mainline does not hold, limited to the
 * scope's paths, names the remote branches that touch it. A branch whose tip is
 * older than the window is no concurrent work and is never walked. Nothing is
 * fetched and no forge is asked: a branch is as the last fetch left it.
 */

// compass: variance-authority.reach

import { gitRead as git } from './git-plain.js';
import { packageOwner, packagesHolding } from './package-owner.js';
import { readWorktrees, real, worktreesOf } from './unmerged-changes.js';
import { branchesTouching, readChangeNames, readChangesWithin } from './unmerged-reads.js';

/** Where an unmerged change was seen: a worktree of this clone, or a branch of one of its remotes. */
export type TouchingPlace =
  | { readonly kind: 'worktree'; readonly path: string; readonly branch?: string }
  | { readonly kind: 'branch'; readonly ref: string };

/** One unmerged change that touches the scope, and the files of the scope it changes; this checkout's own change in full. */
export interface TouchingChange {
  readonly places: readonly TouchingPlace[];
  /** Whether it is the change of the checkout that asked. */
  readonly here: boolean;
  readonly files: readonly string[];
}

/** The unmerged work that touches this checkout's change, and what was not read. */
export interface TouchingWork {
  /** The folders of the packages this checkout's change edits, and its files in no package: empty when it changes nothing. */
  readonly scope: readonly string[];
  readonly changes: readonly TouchingChange[];
  /** How many remote branches were left unread because their tip is older than the window. */
  readonly stale: number;
  /** The worktrees, and the branches, git could not read. */
  readonly unread: readonly TouchingPlace[];
}

/**
 * The unmerged changes of the clone at `root` that edit a package this
 * checkout's change edits, each read from where it left `mainline`, the full
 * ref of the mainline's branch as `refs/remotes/origin/main`, this
 * checkout's first: the other worktrees, and the branches of `remote`, the
 * mainline's, whose tip was committed at or after `since`, in seconds since the
 * epoch. A remote branch that is a worktree's is that worktree's change.
 */
export function unmergedTouching(root: string, mainline: string, remote: string, since: number): TouchingWork {
  const here = real(git(root, ['rev-parse', '--show-toplevel']).trim());
  const trees = worktreesOf(here);
  const own = trees.find((tree) => real(tree.path) === here) ?? { path: here, head: git(here, ['rev-parse', 'HEAD']).trim(), gone: false };
  const [mine] = readChangeNames([{ at: here, head: own.head, worktree: true }], mainline).take();
  if (mine?.unread === true) throw new Error('git could not read this checkout\'s change, such as its index');
  if (mine === undefined || mine.base === undefined || mine.base === null) throw new Error(`\`${mainline}\` and this checkout's HEAD share no history`);
  const edited = [...new Set([...mine.files, ...mine.untracked])].sort();
  const ownChange: TouchingChange = { places: [worktreePlace(own)], here: true, files: edited };
  if (edited.length === 0) return { scope: [], changes: [ownChange], stale: 0, unread: [] };

  const scope = scopeOf(here, edited);
  const within = new Set(scope);
  // The worktrees are read while the remote branches are walked, and the branches that touch the scope then read as any change is.
  const reading = readWorktrees(trees.filter((tree) => real(tree.path) !== here), (asked) => readChangesWithin(asked, mainline, within));
  const { branches, stale } = branchesTouching(here, remote, mainline, since, scope);
  const branchReading = readChangesWithin(branches.map(({ head }) => ({ at: here, head, worktree: false })), mainline, within);
  const seen: { readonly places: TouchingPlace[]; readonly files: Set<string> }[] = [];
  const byBranch = new Map<string, { readonly places: TouchingPlace[]; readonly files: Set<string> } | 'own'>();
  if (own.branch !== undefined) byBranch.set(own.branch, 'own');
  const { read, unread: worktreesUnread } = reading.take();
  const unread: TouchingPlace[] = worktreesUnread.map((path) => worktreePlace(trees.find((tree) => tree.path === path) ?? { path }));
  for (const { tree, names } of read) {
    const change = { places: [worktreePlace(tree)], files: new Set([...names.files, ...names.untracked]) };
    seen.push(change);
    if (tree.branch !== undefined) byBranch.set(tree.branch, change);
  }
  const branchNames = branchReading.take();
  branches.forEach(({ branch: ref }, at) => {
    const names = branchNames[at]!;
    if (names.base === undefined || names.base === null || names.unread) {
      unread.push({ kind: 'branch', ref });
      return;
    }
    const known = byBranch.get(branchName(ref, remote));
    // This checkout's branch, pushed, is its own change, read whole from its files.
    if (known === 'own') return;
    const change = known ?? { places: [], files: new Set<string>() };
    if (known === undefined) seen.push(change);
    change.places.push({ kind: 'branch', ref });
    for (const file of names.files) change.files.add(file);
  });
  const changes = seen.filter(({ files }) => files.size > 0).map(({ places, files }): TouchingChange => ({ places, here: false, files: [...files].sort() }));
  return { scope, changes: [ownChange, ...changes], stale, unread };
}

/** A worktree as a place an unmerged change was seen. */
function worktreePlace(tree: { readonly path: string; readonly branch?: string }): TouchingPlace {
  return { kind: 'worktree', path: tree.path, ...(tree.branch === undefined ? {} : { branch: tree.branch }) };
}

/** The branch of `remote`'s tracking ref, `refs/remotes/<remote>/<branch>`, as a worktree names its own. */
function branchName(ref: string, remote: string): string {
  return ref.slice(`refs/remotes/${remote}/`.length);
}

/**
 * The folders of the packages holding `files`, each file under the deepest of
 * them, and a file no package holds as itself. A package at the top of the
 * clone would be the whole clone: its files are their own scope instead.
 */
function scopeOf(root: string, files: readonly string[]): readonly string[] {
  const folders = packagesHolding(root, files).map(({ directory }) => directory).filter((directory) => directory !== '' && directory !== '.');
  const owner = packageOwner(folders);
  return [...new Set(files.map((file) => {
    const holding = owner(file);
    return holding === '.' ? file : holding;
  }))].sort();
}
