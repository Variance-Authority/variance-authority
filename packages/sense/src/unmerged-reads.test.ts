import { describe, expect, it, vi } from 'vitest';

vi.mock('./addon.js', () => ({ native: () => undefined, nativeRefusal: () => 'scan.node did not load: wrong architecture' }));

const { readChangeNames } = await import('./unmerged-reads.js');

describe('readChangeNames', () => {
  it('refuses with the loader\'s reason when the addon did not load', () => {
    expect(() => readChangeNames([{ at: '/repo', head: 'abc', worktree: true }], 'refs/remotes/origin/main')).toThrow(
      'other changes are read by the native addon, which did not load: scan.node did not load: wrong architecture',
    );
  });
});
