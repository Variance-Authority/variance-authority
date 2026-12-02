/**
 * What `git worktree list --porcelain -z` says of each worktree: one parser for
 * every reader of the list. `-z` ends each field with NUL and each worktree
 * with a second, so a path holding a newline reads whole.
 */

// compass: variance-authority.reach

/** Git's arguments that list the worktrees in the form `worktreeList` reads. */
export const WORKTREE_LIST: readonly string[] = ['worktree', 'list', '--porcelain', '-z'];

/** One worktree as git lists it. */
export interface ListedWorktree {
  readonly path: string;
  /** The commit checked out; absent for a bare repository. */
  readonly head?: string;
  /** The branch checked out, without `refs/heads/`; absent when HEAD is detached. */
  readonly branch?: string;
  readonly bare: boolean;
  /** True when git calls it prunable: its directory is gone. */
  readonly prunable: boolean;
}

/** The worktrees in the output of `WORKTREE_LIST`, in git's order: the primary first. */
export function worktreeList(porcelain: string): readonly ListedWorktree[] {
  return porcelain.split('\0\0').flatMap((block) => {
    const fields = block.split('\0').filter((field) => field !== '');
    const value = (key: string): string | undefined => fields.find((field) => field.startsWith(`${key} `))?.slice(key.length + 1);
    const path = value('worktree');
    if (path === undefined) return [];
    const head = value('HEAD');
    const branch = value('branch')?.replace(/^refs\/heads\//u, '');
    return [{ path, ...(head === undefined ? {} : { head }), ...(branch === undefined ? {} : { branch }), bare: fields.includes('bare'), prunable: fields.some((field) => field === 'prunable' || field.startsWith('prunable ')) }];
  });
}
