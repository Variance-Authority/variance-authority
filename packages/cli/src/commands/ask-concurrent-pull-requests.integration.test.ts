import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { asked, commit, edit, gh, git, glab, home, lines, primary, publish, pullRequests, worktree, write } from './ask-concurrent.fixture.js';

/** `variance ask concurrent` over the open pull requests a stub `gh` lists, beside the worktrees. */

describe('variance ask concurrent, with pull requests', () => {
  it('lists a change that is a worktree and a pull request once, with both places', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(theirs, 'theirs: five');
    const head = git(['rev-parse', 'HEAD'], theirs).trim();
    pullRequests([{ number: 7, headRefOid: head, headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs), pull request #7`);
    expect(out.split(`worktree ${theirs}`)).toHaveLength(2);
    expect(out).not.toMatch(/^pull request #7/mu);
  });

  it('compares a pull request on its own commit when its worktree has undone it', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(theirs, 'theirs: five');
    pullRequests([{ number: 7, headRefOid: git(['rev-parse', 'HEAD'], theirs).trim(), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 5;'); // undone, uncommitted: the pull request still changes it
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #7 (theirs)\n  same lines: src/a.ts 5');
    expect(out).not.toContain(`worktree ${theirs}`);
  });

  it('names the worktree alone when only its uncommitted edits share, not the pull request it pushed', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(theirs, 'src/b.ts', 9, 'export const line9 = 900;');
    commit(theirs, 'theirs: nine');
    pullRequests([{ number: 7, headRefOid: git(['rev-parse', 'HEAD'], theirs).trim(), headRefName: 'theirs', files: [{ path: 'src/b.ts' }] }]);
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;'); // uncommitted, not in the pull request
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)\n  same lines: src/a.ts 5`);
    expect(out).not.toContain('pull request #7');
  });

  it('says a pull request listed with as many files as `gh` gives may share more', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const files = Array.from({ length: 100 }, (_, at) => ({ path: `docs/${String(at)}.md` }));
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'big', files }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('#9: `gh` lists only its first 100 files, so it may share more than this says.');
  });

  it('says a pull request into another branch than the mainline lists its files against that branch', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'fix', baseRefName: 'release', files: [{ path: 'src/c.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('#9: `gh` lists its files against `release`, not the mainline, so what it shares may differ from this.');
  });

  it('knows a pull request by its branch before its commit, when worktrees share the commit', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const two = worktree(root, 'two');
    edit(two, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(two, 'two: five');
    const one = worktree(root, 'one', 'two'); // on two's commit
    edit(one, 'src/c.ts', 5, 'export const line5 = 5000;');
    pullRequests([{ number: 5, headRefOid: git(['rev-parse', 'HEAD'], two).trim(), headRefName: 'two', files: [] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    commit(mine, 'mine: five');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${two} (two), pull request #5 (two)\n  same lines: src/a.ts 5`);
    expect(out).toContain(`worktree ${one} (one)\n  same lines: src/a.ts 5`);
  });

  it('compares each of the pull requests that share a head by its own files', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    pullRequests([
      { number: 7, headRefOid: 'f'.repeat(40), headRefName: 'seven', files: [{ path: 'src/c.ts' }] },
      { number: 8, headRefOid: 'f'.repeat(40), headRefName: 'eight', files: [{ path: 'src/b.ts' }] },
      { number: 9, headRefOid: 'f'.repeat(40), headRefName: 'nine', baseRefName: 'release', files: [{ path: 'src/a.ts' }] },
    ]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #9 (nine)\n  same file: src/a.ts');
    expect(out).not.toContain('#7 (seven)');
    expect(out).not.toContain('#8 (eight)');
    expect(out).toContain('#9: `gh` lists its files against `release`');
  });

  it('knows a pull request by its branch when the worktree has committed past its pushed head', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    commit(mine, 'mine: pushed');
    const minePushed = git(['rev-parse', 'HEAD'], mine).trim();
    edit(mine, 'src/a.ts', 6, 'export const line6 = 60;');
    commit(mine, 'mine: after the push');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(theirs, 'theirs: pushed');
    const theirsPushed = git(['rev-parse', 'HEAD'], theirs).trim();
    edit(theirs, 'src/a.ts', 7, 'export const line7 = 700;');
    commit(theirs, 'theirs: after the push');
    pullRequests([
      { number: 3, headRefOid: minePushed, headRefName: 'mine', files: [{ path: 'src/a.ts' }] },
      { number: 4, headRefOid: theirsPushed, headRefName: 'theirs', files: [{ path: 'src/a.ts' }] },
    ]);

    const out = await asked(mine);
    expect(out).not.toContain('#3');
    expect(out).toContain(`worktree ${theirs} (theirs)\n  same lines: src/a.ts 5-7`);
    expect(out).toContain('pull request #4 (theirs)\n  same lines: src/a.ts 5-6');
    expect(out.match(/pull request #4/gu)).toHaveLength(1);
    expect(out).not.toContain('shares nothing');
  });

  it('compares a pull request whose head this clone does not hold by its files alone, and says so', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'elsewhere', baseRefName: 'main', files: [{ path: 'src/a.ts' }, { path: 'src/c.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #9 (elsewhere)');
    expect(out).toContain('  same file: src/a.ts');
    expect(out).toContain('#9: its head is not in this clone, so only its files were compared.');
    expect(out).not.toContain('not the mainline');
  });

  it('compares a pull request git cannot place against the mainline by its files, and says why', async () => {
    const root = primary();
    const apart = worktree(root, 'apart');
    git(['checkout', '--quiet', '--orphan', 'unrelated'], apart);
    commit(apart, 'no shared history');
    const head = git(['rev-parse', 'HEAD'], apart).trim();
    git(['worktree', 'remove', '--force', apart], root);
    pullRequests([{ number: 11, headRefOid: head, headRefName: 'unrelated', files: [{ path: 'src/a.ts' }] }]);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #11 (unrelated)');
    expect(out).toContain('  same file: src/a.ts');
    expect(out).toContain('#11: git could not read its lines, so only its files were compared.');
  });

  it('answers the worktrees and names the pull requests as not read when `gh` fails', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    expect(out).toContain('Open pull requests were not read: `gh pr list` failed (exit 1).');
  });

  it.each([
    ['a path', (): string => join(home, 'origin.git')],
    ['a `file://` URL', (): string => `file://${join(home, 'origin.git')}`],
  ])('says there are no open proposals to read, and asks no forge, when every remote is a local repository named by %s', async (_, url) => {
    const root = primary(url());
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    const asks = join(home, 'gh-asked');
    gh(`touch '${asks}'; exit 1`);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    expect(out).not.toContain('were not read');
    expect(out).toContain('No open proposals to read: the mainline is on no remote whose URL names a host.');
    expect(existsSync(asks)).toBe(false);
  });

  it.each([
    ['is a local repository, though another remote is on GitHub', (): string => join(home, 'origin.git'), true],
    ['has a URL that does not parse', (): string => 'https://[acme/app.git', false],
  ])('says there are no open proposals to read, and asks no forge, when the mainline\'s remote %s', async (_, url, second) => {
    const root = primary(url());
    if (second) git(['remote', 'add', 'github', 'https://github.com/acme/app.git'], root);
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('No open proposals to read: the mainline is on no remote whose URL names a host.');
    expect(out).not.toContain('pull request #9');
    expect(existsSync(join(home, 'gh-asked'))).toBe(false);
  });

  it('says there are no open proposals to read when the mainline the share names is no remote\'s branch', async () => {
    const root = primary();
    git(['update-ref', 'refs/remotes/upstream/main', 'HEAD'], root);
    const mine = worktree(root, 'mine', 'refs/remotes/upstream/main');
    writeFileSync(join(mine, 'variance.config.json'), JSON.stringify({ share: { kind: 'git', remote: 'upstream', mainlines: ['main'] } }));
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('its merge base with refs/remotes/upstream/main.');
    expect(out).toContain('No open proposals to read: the mainline is on no remote whose URL names a host.');
    expect(existsSync(join(home, 'gh-asked'))).toBe(false);
  });

  it('names the host and says its open proposals are not read when neither `glab` nor `gh` owns it, and that nothing failed', async () => {
    const root = primary('git@forge.example:acme/app.git');
    const mine = worktree(root, 'mine');
    gh("echo 'none of the git remotes configured for this repository point to a known GitHub host. To tell gh about a new GitHub host, please use `gh auth login`' >&2; exit 1");
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).not.toContain('failed');
    expect(out).toContain('Open proposals on forge.example are not read: no CLI here reads that host (`glab` holds no login for it and does not name it as its host; `gh` holds no login for it).');
  });

  it('names the host and says its open proposals are not read when `gh` holds no login and `glab` does not own it, and that nothing failed', async () => {
    const root = primary('git@forge.example:acme/app.git');
    const mine = worktree(root, 'mine');
    gh("echo 'To get started with GitHub CLI, please run:  gh auth login' >&2; exit 4");
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).not.toContain('failed');
    expect(out).toContain('Open proposals on forge.example are not read: no CLI here reads that host (`glab` holds no login for it and does not name it as its host; `gh` holds no login for it).');
  });

  it('names the pull requests as not read, and says `gh` failed, when `gh` refuses its login on a GitHub host', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    gh("case \"$*\" in \"auth token --hostname github.com\") echo gho_stub; exit 0 ;; esac; printf 'HTTP 401: Bad credentials (https://api.github.com/graphql)\\nTry authenticating with:  gh auth login\\n' >&2; exit 1");
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('Open pull requests were not read: `gh pr list` failed (exit 1).');
  });

  it('asks `gh` when a remote fetches from a local repository and pushes to GitHub', async () => {
    const root = primary(join(home, 'origin.git'));
    git(['remote', 'set-url', '--push', 'origin', 'https://github.com/acme/app.git'], root);
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #9 (theirs)');
    expect(out).not.toContain('No open proposals to read');
    expect(readFileSync(join(home, 'gh-asked'), 'utf8')).toContain('pr list --repo github.com/acme/app ');
  });

  it("does not take another remote's pull requests for the mainline's, when the mainline's remote is on a host no CLI reads", async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    git(['remote', 'add', 'github', 'https://github.com/acme/other.git'], root);
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).not.toContain('pull request #9');
    expect(out).toContain('Open proposals on gitlab.example are not read: no CLI here reads that host');
  });

  it.each(['GITLAB_TOKEN', 'GITLAB_ACCESS_TOKEN', 'OAUTH_TOKEN'])('reads the pull requests of a GitHub mainline through `gh`, though `%s` gives `glab` a token for any host', async (variable) => {
    const root = primary();
    const mine = worktree(root, 'mine');
    vi.stubEnv(variable, 'glpat_env');
    glab(`case "$*" in "config get token --host "*) [ -n "$${variable}" ] && echo "$${variable}" ;; "config get host") echo gitlab.com ;; *) exit 1 ;; esac`);
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #9 (theirs)');
    expect(out).not.toContain('not read');
  });

  /** A `gh` storing no token, which answers `auth token` for any host from `variable` as `gh` does, and lists one pull request. */
  function ghFromEnvironment(variable: string): void {
    writeFileSync(join(home, 'prs.json'), JSON.stringify([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]));
    gh([
      `echo "$*" >> '${join(home, 'gh-asked')}'`,
      'case "$*" in',
      `  "auth token --hostname "*) [ -n "$${variable}" ] && echo "$${variable}" || exit 1 ;;`,
      `  "pr list "*) cat '${join(home, 'prs.json')}' ;;`,
      '  *) exit 1 ;;',
      'esac',
    ].join('\n'));
  }

  it.each(['GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN', 'GH_TOKEN', 'GITHUB_TOKEN'])('does not send `%s` to a host `glab` declines, and names it as read by no CLI here', async (variable) => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    vi.stubEnv(variable, 'ghp_env');
    ghFromEnvironment(variable);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('Open proposals on gitlab.example are not read: no CLI here reads that host');
    expect(readFileSync(join(home, 'gh-asked'), 'utf8')).not.toContain('pr list');
  });

  it.each([
    ['GH_TOKEN', 'github.com', undefined],
    ['GITHUB_TOKEN', 'github.com', undefined],
    ['GH_ENTERPRISE_TOKEN', 'ghe.example', 'ghe.example'],
    ['GITHUB_ENTERPRISE_TOKEN', 'ghe.example', 'ghe.example'],
  ])('reads the pull requests of `gh`\'s own host with a token from `%s` alone', async (variable, host, named) => {
    const root = primary(`https://${host}/acme/app.git`);
    const mine = worktree(root, 'mine');
    vi.stubEnv(variable, 'ghp_env');
    if (named !== undefined) vi.stubEnv('GH_HOST', named);
    ghFromEnvironment(variable);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #9 (theirs)');
    expect(out).not.toContain('not read');
    expect(out).not.toContain('ghp_env');
  });

  it('asks `gh` for the mainline\'s remote, whatever repository `GH_REPO` names', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    vi.stubEnv('GH_REPO', 'other/repo');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #9 (theirs)');
    expect(readFileSync(join(home, 'gh-asked'), 'utf8')).toContain('pr list --repo github.com/acme/app ');
  });

  it('asks no forge when every remote is a local repository, whatever repository `GH_REPO` names', async () => {
    const root = primary(join(home, 'origin.git'));
    const mine = worktree(root, 'mine');
    vi.stubEnv('GH_REPO', 'acme/app');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('No open proposals to read: the mainline is on no remote whose URL names a host.');
    expect(existsSync(join(home, 'gh-asked'))).toBe(false);
  });

  it('reads the pull requests of a host `gh` stores a token for, though `gh auth status` fails there', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #9 (theirs)');
    expect(out).not.toContain('holds no login');
    expect(out).not.toContain('gho_stub');
    const asks = readFileSync(join(home, 'gh-asked'), 'utf8');
    expect(asks).toContain('auth token --hostname github.com');
    expect(asks).not.toContain('auth status');
  });

  it('reads the lines of a pull request whose head this clone holds and no worktree has checked out', async () => {
    const root = primary();
    const elsewhere = worktree(root, 'elsewhere');
    edit(elsewhere, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(elsewhere, 'elsewhere: five');
    const head = git(['rev-parse', 'HEAD'], elsewhere).trim();
    git(['worktree', 'remove', elsewhere], root);
    pullRequests([{ number: 8, headRefOid: head, headRefName: 'elsewhere', files: [{ path: 'src/a.ts' }] }]);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #8 (elsewhere)');
    expect(out).toContain('  same lines: src/a.ts 5');
    expect(out).not.toContain('only its files were compared');
  });

  it('carries the lines of a pull request held as a commit alone to this change\'s base, when the mainline moved between them', async () => {
    const root = primary();
    const elsewhere = worktree(root, 'elsewhere');
    edit(elsewhere, 'src/a.ts', 5, 'export const line5 = 500;');
    commit(elsewhere, 'elsewhere: five');
    const head = git(['rev-parse', 'HEAD'], elsewhere).trim();
    git(['worktree', 'remove', elsewhere], root);
    write(root, 'src/a.ts', lines(2, 100) + lines(20));
    commit(root, 'the mainline adds two lines above');
    publish(root);
    pullRequests([{ number: 8, headRefOid: head, headRefName: 'elsewhere', files: [{ path: 'src/a.ts' }] }]);
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 7, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('pull request #8 (elsewhere)\n  same lines: src/a.ts 7');
  });

  it.each([
    ['github.com', 'https://github.com/acme/app.git'],
    ['gitlab.com', 'https://gitlab.com/acme/app.git'],
  ])('names %s as read by no CLI here, and says neither `glab` nor `gh` is installed, when neither is', async (host, url) => {
    const root = primary(url);
    const mine = worktree(root, 'mine');
    const bin = join(home, 'git-only');
    mkdirSync(bin);
    symlinkSync(execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim(), join(bin, 'git'));
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    vi.stubEnv('PATH', bin);

    const out = await asked(mine);
    expect(out).not.toContain('pull requests');
    expect(out).toContain(`Open proposals on ${host} are not read: no CLI here reads that host (\`glab\` is not installed; \`gh\` is not installed).`);
  });

  it("does not take a fork's pull request on this checkout's branch name for this change", async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    pullRequests([{ number: 12, headRefOid: 'f'.repeat(40), headRefName: 'mine', isCrossRepository: true, files: [{ path: 'src/a.ts' }] }]);

    const out = await asked(mine);
    expect(out).toContain('pull request #12 (mine)');
    expect(out).toContain('  same file: src/a.ts');
  });

  it('names the pull requests as not read when `gh` answers with something that is not its JSON', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    gh("echo 'not json'");
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('Open pull requests were not read: `gh pr list` answered with something that is not its JSON.');
  });
});
