import { describe, expect, it } from 'vitest';
import { asked, commit, edit, fetched, git, leftAlone, lines, oldCommit, primary, publish, worktree, write } from './ask-concurrent.fixture.js';
import { run } from './ask-packages.fixture.js';

/**
 * `variance ask concurrent` names work active within the window, not every
 * unmerged change: a worktree by its git directory's times, a remote branch by
 * when a fetch last moved its tracking ref, never by its commit's date.
 */

describe('variance ask concurrent, within the window', () => {
  it('names a remote branch a fetch moved ten minutes ago, though its commit is months old', async () => {
    const root = primary();
    fetched(root, 'theirs', oldCommit(root, 'src/a.ts', 5, 120), 10);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('branch origin/theirs');
    expect(out).toContain('  same lines: src/a.ts 5');
  });

  it('names no remote branch and no worktree left alone for longer than the window', async () => {
    const root = primary();
    fetched(root, 'stale', oldCommit(root, 'src/a.ts', 5, 120), 180);
    const idle = worktree(root, 'idle');
    edit(idle, 'src/a.ts', 6, 'export const line6 = 60;');
    commit(idle, 'idle: six');
    leftAlone(idle, 3);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).not.toContain('origin/stale');
    expect(out).not.toContain(idle);
    expect(out).toContain('No other change active since');
    expect(out).toMatch(/2 hours ago, is not read: 2 worktrees and remote branches\. Remote branches are as fresh as the last fetch, and this clone has not fetched\. An edit no git command has looked at yet, and a pull request from a fork, are not seen\./u);
  });

  it('widens the window to what `--since` says', async () => {
    const root = primary();
    fetched(root, 'stale', oldCommit(root, 'src/a.ts', 5, 120), 180);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine, '--since', '4h')).toContain('branch origin/stale');
  });

  it('refuses a window it cannot read, and says how to spell one', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    process.chdir(mine);

    const answered = await run(['ask', 'concurrent', '--since', 'two hours']);
    expect(answered.err).toContain('`--since two hours` is no window: say minutes, hours or days, such as `30m`, `2h` or `3d`.');
    expect(answered.code).not.toBe(0);
  });

  it('lists a change that is a worktree and its pushed branch once, with both places', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(theirs, 'theirs: five');
    fetched(root, 'theirs', git(['rev-parse', 'HEAD'], theirs).trim(), 5);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs), branch origin/theirs`);
    expect(out.split(`worktree ${theirs}`)).toHaveLength(2);
  });

  it('compares a pushed branch on its own commit when its worktree has undone it', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(theirs, 'theirs: five');
    fetched(root, 'theirs', git(['rev-parse', 'HEAD'], theirs).trim(), 5);
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 5;'); // undone, uncommitted: the pushed branch still changes it
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('branch origin/theirs\n  same lines: src/a.ts 5');
    expect(out).not.toContain(`worktree ${theirs}`);
  });

  it("does not take this checkout's own pushed branch for another change", async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    commit(mine, 'mine: five');
    fetched(root, 'mine', git(['rev-parse', 'HEAD'], mine).trim(), 5);

    const out = await asked(mine);
    expect(out).not.toContain('origin/mine');
    expect(out).toContain('No other change active since');
  });

  it("carries the lines of a remote branch to this change's base, when the mainline moved between them", async () => {
    const root = primary();
    const head = oldCommit(root, 'src/a.ts', 5, 0);
    write(root, 'src/a.ts', lines(2, 100) + lines(20));
    commit(root, 'the mainline adds two lines above');
    publish(root);
    fetched(root, 'elsewhere', head, 5);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 7, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('branch origin/elsewhere\n  same lines: src/a.ts 7');
  });
});
