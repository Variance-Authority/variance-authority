import { describe, expect, it } from 'vitest';
import { worktreeList } from './worktree-list.js';

describe('worktreeList', () => {
  it('reads each worktree, a path with a newline whole, a detached one with no branch, and a gone one as prunable', () => {
    const listed = [
      'worktree /repo\0HEAD aaaa\0branch refs/heads/main\0',
      'worktree /repo/odd\nname\0HEAD bbbb\0detached\0',
      'worktree /gone\0HEAD cccc\0branch refs/heads/gone\0prunable gitdir file points to non-existent location\0',
      'worktree /bare\0bare\0',
      '',
    ].join('\0');

    expect(worktreeList(listed)).toEqual([
      { path: '/repo', head: 'aaaa', branch: 'main', bare: false, prunable: false },
      { path: '/repo/odd\nname', head: 'bbbb', bare: false, prunable: false },
      { path: '/gone', head: 'cccc', branch: 'gone', bare: false, prunable: true },
      { path: '/bare', bare: true, prunable: false },
    ]);
  });
});
