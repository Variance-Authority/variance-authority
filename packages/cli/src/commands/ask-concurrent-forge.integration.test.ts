import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { asked, edit, gh, GH_TOKENS, git, glab, glabRootToken, home, primary, pullRequests, sent, worktree } from './ask-concurrent.fixture.js';

/** Which forge's CLI `variance ask concurrent` asks for the open proposals of the mainline's remote, and what it says when none is asked or none owns the host. */

describe('variance ask concurrent, choosing the forge', () => {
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
    expect(out).toContain("No open proposals to read: the mainline's remote `origin` is a repository on this machine.");
    expect(existsSync(asks)).toBe(false);
  });

  it('says there are no open proposals to read, and asks no forge, when the mainline\'s remote is a local repository, though another remote is on GitHub', async () => {
    const root = primary(join(home, 'origin.git'));
    git(['remote', 'add', 'github', 'https://github.com/acme/app.git'], root);
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain("No open proposals to read: the mainline's remote `origin` is a repository on this machine.");
    expect(out).not.toContain('pull request #9');
    expect(existsSync(join(home, 'gh-asked'))).toBe(false);
  });

  it('says there are no open proposals to read, and asks no forge, when the mainline\'s remote is a Windows drive path', async () => {
    const root = primary('C:/repos/app');
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain("No open proposals to read: the mainline's remote `origin` is a repository on this machine.");
    expect(existsSync(join(home, 'gh-asked'))).toBe(false);
  });

  it.each([
    ['is reached through a remote helper', 'ext::ssh -p 2222 forge.example %S app'],
    ['has a URL that does not parse', 'https://[acme/app.git'],
  ])('names the open proposals as not read, and asks no forge, when the mainline\'s remote %s', async (_, url) => {
    const root = primary(url);
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('Open proposals were not read: no host could be read from the URL of the remote `origin`.');
    expect(out).not.toContain('No open proposals to read');
    expect(existsSync(join(home, 'gh-asked'))).toBe(false);
  });

  it('names the open proposals as not read, and asks no forge, when the share names a remote this clone does not have', async () => {
    const root = primary();
    git(['update-ref', 'refs/remotes/upstream/main', 'HEAD'], root);
    const mine = worktree(root, 'mine', 'refs/remotes/upstream/main');
    writeFileSync(join(mine, 'variance.config.json'), JSON.stringify({ share: { kind: 'git', remote: 'upstream', mainlines: ['main'] } }));
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('its merge base with refs/remotes/upstream/main.');
    expect(out).toContain('Open proposals were not read: this clone has no remote named `upstream`.');
    expect(out).not.toContain('No open proposals to read');
    expect(existsSync(join(home, 'gh-asked'))).toBe(false);
  });

  it('reads the open proposals of the remote the share names, not of `origin`', async () => {
    const root = primary(join(home, 'origin.git'));
    git(['remote', 'add', 'upstream', 'https://github.com/acme/upstream.git'], root);
    git(['update-ref', 'refs/remotes/upstream/main', 'HEAD'], root);
    const mine = worktree(root, 'mine', 'refs/remotes/upstream/main');
    writeFileSync(join(mine, 'variance.config.json'), JSON.stringify({ share: { kind: 'git', remote: 'upstream', mainlines: ['main'] } }));
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('pull request #9 (theirs)');
    expect(readFileSync(join(home, 'gh-asked'), 'utf8')).toContain('pr list --repo github.com/acme/upstream ');
  });

  it('names the host and says its open proposals are not read when neither `glab` nor `gh` owns it, and that nothing failed', async () => {
    const root = primary('git@forge.example:acme/app.git');
    const mine = worktree(root, 'mine');
    gh("echo 'none of the git remotes configured for this repository point to a known GitHub host. To tell gh about a new GitHub host, please use `gh auth login`' >&2; exit 1");
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).not.toContain('failed');
    expect(out).toContain('Open proposals on forge.example are not read: no CLI here reads that host (`gh` stores no login for it; `glab` stores no login for it and does not name it as its host).');
  });

  it('names the host and says its open proposals are not read when `gh` stores no login and `glab` does not own it, and that nothing failed', async () => {
    const root = primary('git@forge.example:acme/app.git');
    const mine = worktree(root, 'mine');
    gh("echo 'To get started with GitHub CLI, please run:  gh auth login' >&2; exit 4");
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).not.toContain('failed');
    expect(out).toContain('Open proposals on forge.example are not read: no CLI here reads that host (`gh` stores no login for it; `glab` stores no login for it and does not name it as its host).');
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

  it('does not let `glab` own github.com by its root token, and names the host as read by no CLI here when `gh` stores no login for it', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    gh('exit 1');
    glabRootToken();
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('Open proposals on github.com are not read: no CLI here reads that host');
    expect(readFileSync(join(home, 'glab-asked'), 'utf8')).not.toContain('api graphql');
  });

  it('asks `gh` first on a GitHub host it owns, and never `glab`', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    glabRootToken();
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('pull request #9 (theirs)');
    expect(existsSync(join(home, 'glab-asked'))).toBe(false);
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
      `  "pr list "*) ${sent('gh', GH_TOKENS)}; cat '${join(home, 'prs.json')}' ;;`,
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
    expect(readFileSync(join(home, 'gh-sent'), 'utf8')).toContain(`${variable}=ghp_env`);
  });

  it.each([
    ['GH_TOKEN', 'github.com', undefined],
    ['GITHUB_TOKEN', 'github.com', undefined],
    ['GH_ENTERPRISE_TOKEN', 'ghe.example', 'ghe.example'],
  ])('sends `gh` the token `%s` holds for its own host, though it stores a login there too', async (variable, host, named) => {
    const root = primary(`https://${host}/acme/app.git`);
    const mine = worktree(root, 'mine');
    vi.stubEnv(variable, 'ghp_mine');
    if (named !== undefined) vi.stubEnv('GH_HOST', named);
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }], host);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('pull request #9 (theirs)');
    expect(readFileSync(join(home, 'gh-sent'), 'utf8')).toContain(`${variable}=ghp_mine`);
  });

  it.each(['GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN'])('sends `gh` the token it stores for the host it lists from, never `%s`, meant for another host', async (variable) => {
    const root = primary('https://ghe-b.example/acme/app.git');
    const mine = worktree(root, 'mine');
    vi.stubEnv(variable, 'ghe_a_token');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }], 'ghe-b.example');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('pull request #9 (theirs)');
    expect(readFileSync(join(home, 'gh-asked'), 'utf8')).toContain('pr list --repo ghe-b.example/acme/app ');
    expect(readFileSync(join(home, 'gh-sent'), 'utf8')).not.toContain('ghe_a_token');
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
    expect(out).toContain("No open proposals to read: the mainline's remote `origin` is a repository on this machine.");
    expect(existsSync(join(home, 'gh-asked'))).toBe(false);
  });

  it('reads the pull requests of a host `gh` stores a token for, though `gh auth status` fails there', async () => {
    const root = primary();
    const mine = worktree(root, 'mine');
    pullRequests([{ number: 9, headRefOid: 'f'.repeat(40), headRefName: 'theirs', files: [{ path: 'src/a.ts' }] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('pull request #9 (theirs)');
    expect(out).not.toContain('stores no login');
    expect(out).not.toContain('gho_stub');
    const asks = readFileSync(join(home, 'gh-asked'), 'utf8');
    expect(asks).toContain('auth token --hostname github.com');
    expect(asks).not.toContain('auth status');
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
    expect(out).toContain(`Open proposals on ${host} are not read: no CLI here reads that host (\`gh\` is not installed; \`glab\` is not installed).`);
  });
});
