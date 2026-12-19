import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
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
    expect(out).toMatch(/2 hours ago, is not read: 2 worktrees and remote branches\. Remote branches are as fresh as the last fetch, and this clone has not fetched\. A pull request from a fork is not seen\./u);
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
    expect(answered.err).toContain('`--since two hours` is no window: say hours, days or weeks, such as `1h`, `2h` or `3d`.');
    // `m` is a month wherever a span is typed, and a month has no fixed length.
    expect((await run(['ask', 'concurrent', '--since', '30m'])).err).toContain('`--since 30m` is no window');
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

  it('does not date a remote branch no fetch has logged by its commit, and names it as undated', async () => {
    const root = primary();
    const head = oldCommit(root, 'src/a.ts', 5, 0);
    git(['-c', 'core.logAllRefUpdates=false', 'update-ref', 'refs/remotes/origin/cloned', head], root);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).not.toContain('branch origin/cloned');
    expect(out).toContain('1 remote branch has no fetch in its log, so when it moved is not known, and it is not read.');
  });

  it('says how long ago the clone last fetched, from whichever worktree fetched', async () => {
    const root = primary();
    const fetcher = worktree(root, 'fetcher');
    const fetchHead = git(['rev-parse', '--path-format=absolute', '--git-path', 'FETCH_HEAD'], fetcher).trim();
    writeFileSync(fetchHead, '');
    const at = Date.now() / 1000 - 30 * 60;
    utimesSync(fetchHead, at, at);
    leftAlone(fetcher, 3);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('is not read: 1 worktree or remote branch. Remote branches are as fresh as the last fetch, and the last fetch was 30 minutes ago.');
  });

  it('says nothing of the window when it left nothing out', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).not.toContain('Work moved before');
  });

  it('names a worktree whose file was edited within the window, though no git command has looked at it since', async () => {
    const root = primary();
    const quiet = worktree(root, 'quiet');
    leftAlone(quiet, 3);
    edit(quiet, 'src/a.ts', 5, 'export const line5 = 55;');
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain(`worktree ${quiet} (quiet)\n  same lines: src/a.ts 5`);
  });

  it('names a branch of another remote that shares this checkout\'s branch name', async () => {
    const root = primary();
    git(['remote', 'add', 'upstream', 'https://example.invalid/upstream.git'], root);
    fetched(root, 'mine', oldCommit(root, 'src/a.ts', 5, 0), 5, 'upstream');
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('branch upstream/mine\n  same lines: src/a.ts 5');
  });

  it('names a branch a fetch moved in the window that shares no history with the mainline as not read', async () => {
    const root = primary();
    const empty = git(['hash-object', '-w', '-t', 'tree', '/dev/null'], root).trim();
    fetched(root, 'pages', git(['commit-tree', empty, '-m', 'pages'], root).trim(), 10);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toMatch(/origin\/pages[^\n]*could not be read/u);
  });

  it('names the remote branches of a clone that keeps its refs in reftable as not read', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    // The folder a reftable clone keeps its refs in, laid out by hand: git before 2.46 cannot migrate a clone, and the reader asks only whether it is there.
    mkdirSync(join(root, '.git', 'reftable'));
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('this clone keeps its refs in reftable, whose logs are not read here');
  });

  it('asks a worktree idle by its git files about the asked files alone, never its whole tree', async () => {
    const root = primary();
    const quiet = worktree(root, 'quiet');
    edit(quiet, 'src/b.ts', 5, 'export const line5 = 55;');
    leftAlone(quiet, 3);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const ran = await tracedGit(() => asked(mine));
    // A command that walks the worktree's files: each names the asked file, and nothing walks the rest.
    const walks = ran.filter(({ at, said }) => at === realpathSync(quiet) && /\b(?:status|diff-index|diff-files|ls-files|diff)\b/u.test(said));
    expect(walks.length).toBeGreaterThan(0);
    for (const { said } of walks) expect(said, said).toMatch(/ -- src\/a\.ts$/u);
  });
});

/** The git commands `ask` starts, each with the folder it ran in, through a `git` on PATH that logs and passes on. */
async function tracedGit(ask: () => Promise<string>): Promise<readonly { readonly at: string; readonly said: string }[]> {
  const shim = mkdtempSync(join(tmpdir(), 'va-git-shim-'));
  const log = join(shim, 'ran.log');
  const real = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  writeFileSync(join(shim, 'git'), `#!/bin/sh\nprintf '%s\\t%s\\n' "$(pwd -P)" "$*" >> '${log}'\nexec '${real}' "$@"\n`);
  chmodSync(join(shim, 'git'), 0o755);
  writeFileSync(log, '');
  const path = process.env['PATH'];
  process.env['PATH'] = `${shim}:${path ?? ''}`;
  try {
    await ask();
  } finally {
    process.env['PATH'] = path;
  }
  return readFileSync(log, 'utf8').split('\n').filter((line) => line !== '').map((line) => {
    const [at = '', said = ''] = line.split('\t');
    return { at, said };
  });
}
