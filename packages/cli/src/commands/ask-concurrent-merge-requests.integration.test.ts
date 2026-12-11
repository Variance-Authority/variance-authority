import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { asked, edit, gh, glab, home, mergeRequests, primary, worktree } from './ask-concurrent.fixture.js';

/** `variance ask concurrent` over the open merge requests a stub `glab` lists, when the mainline's remote is on a GitLab host. */

describe('variance ask concurrent, with merge requests', () => {
  it('names a merge request that changes a file this change does, read through `glab` from the host it stores a token for', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    gh("echo 'none of the git remotes configured for this repository point to a known GitHub host.' >&2; exit 1");
    mergeRequests('gitlab.example', [
      { iid: 7, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] },
      { iid: 8, sha: 'e'.repeat(40), source_branch: 'apart', target_branch: 'main', paths: ['src/c.ts'] },
    ]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('merge request !7 (theirs)\n  same file: src/a.ts');
    expect(out).not.toContain('!8 (apart)');
    expect(out).toContain('!7: its head is not in this clone, so only its files were compared.');
    expect(out).not.toContain('not read');
    const asks = readFileSync(join(home, 'glab-asked'), 'utf8');
    expect(asks).toContain('api graphql --hostname gitlab.example -f query=');
    expect(asks).toContain(' -f path=acme/app\n');
    expect(asks).not.toContain('merge_requests');
    expect(asks).not.toContain('/diffs');
    expect(asks).not.toMatch(/\btitle\b|\bdescription\b/u);
  });

  it('reads the merge requests of a host `glab` stores a token for, though `glab auth status` fails there', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    mergeRequests('gitlab.example', [{ iid: 4, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('merge request !4 (theirs)\n  same file: src/a.ts');
    expect(out).not.toContain('stores no login');
    expect(out).not.toContain('no CLI here reads that host');
    expect(out).not.toContain('glpat_stub');
    const asks = readFileSync(join(home, 'glab-asked'), 'utf8');
    expect(asks).toContain('config get token --host gitlab.example\n');
    expect(asks).not.toContain('auth status');
  });

  it.each(['gitlab.example', 'https://gitlab.example/', 'HTTP://GitLab.example'])('reads the merge requests of the host `GITLAB_HOST` names as %s, with a token from the environment alone', async (named) => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    vi.stubEnv('GITLAB_HOST', named);
    vi.stubEnv('GITLAB_TOKEN', 'glpat_env');
    mergeRequests('nowhere.example', [{ iid: 4, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('merge request !4 (theirs)\n  same file: src/a.ts');
    expect(out).not.toContain('glpat_env');
    expect(readFileSync(join(home, 'glab-sent'), 'utf8')).toContain('GITLAB_TOKEN=glpat_env');
  });

  it('sends `glab` the `GITLAB_TOKEN` it holds for the host `GITLAB_HOST` names, though it stores a login there too', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    vi.stubEnv('GITLAB_HOST', 'gitlab.example');
    vi.stubEnv('GITLAB_TOKEN', 'glpat_mine');
    mergeRequests('gitlab.example', [{ iid: 4, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('merge request !4 (theirs)');
    expect(readFileSync(join(home, 'glab-sent'), 'utf8')).toContain('GITLAB_TOKEN=glpat_mine');
  });

  it.each(['GITLAB_TOKEN', 'GITLAB_ACCESS_TOKEN', 'OAUTH_TOKEN'])('sends `glab` the token it stores for the host it lists from, never `%s`, meant for its own host', async (variable) => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    vi.stubEnv(variable, 'glpat_other');
    mergeRequests('gitlab.example', [{ iid: 4, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('merge request !4 (theirs)');
    expect(readFileSync(join(home, 'glab-sent'), 'utf8')).not.toContain('glpat_other');
  });

  it('reads the merge requests of the host `glab` names as its own, without a login there', async () => {
    const root = primary('git@gitlab.com:acme/group/app.git');
    const mine = worktree(root, 'mine');
    mergeRequests('elsewhere.example', [{ iid: 3, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('merge request !3 (theirs)\n  same file: src/a.ts');
    expect(readFileSync(join(home, 'glab-asked'), 'utf8')).toContain('api graphql --hostname gitlab.com -f query=');
    expect(readFileSync(join(home, 'glab-asked'), 'utf8')).toContain(' -f path=acme/group/app\n');
  });

  it('keeps the port of an HTTPS remote in the host `glab` is asked about', async () => {
    const root = primary('https://gitlab.example.com:8443/acme/app.git');
    const mine = worktree(root, 'mine');
    mergeRequests('gitlab.example.com:8443', [{ iid: 4, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('merge request !4 (theirs)\n  same file: src/a.ts');
    expect(readFileSync(join(home, 'glab-asked'), 'utf8')).toContain('api graphql --hostname gitlab.example.com:8443 -f query=');
  });

  it('answers the worktrees and names the merge requests as not read when `glab` owns the host and its API fails', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    glab('case "$*" in "config get token --host gitlab.example") echo glpat_stub ;; "config get token") ;; "api "*) echo "glab: 503 Service Unavailable" >&2; exit 1 ;; *) exit 1 ;; esac');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    expect(out).toContain('Open merge requests were not read: `glab api` failed (exit 1): glab: 503 Service Unavailable.');
  });

  it('says a merge request may share more when `glab` lists fewer of its files than it changes', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    mergeRequests('gitlab.example', [{ iid: 4, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/c.ts'], fileCount: 3 }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('!4: `glab` lists fewer of its files than it changes, so it may share more than this says.');
    expect(out).not.toContain('not read');
  });

  it("does not take a fork's merge request on this checkout's branch name for this change", async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    mergeRequests('gitlab.example', [{ iid: 12, sha: 'f'.repeat(40), source_branch: 'mine', target_branch: 'main', paths: ['src/a.ts'], sourceProjectId: 2 }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('merge request !12 (mine)');
    expect(out).toContain('  same file: src/a.ts');
  });

  it('keeps apart two merge requests GitLab gives no head for, and says so rather than that their head is not in this clone', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    const node = (iid: string, sourceBranch: string): object => ({ iid, diffHeadSha: null, sourceBranch, targetBranch: 'main', sourceProjectId: 1, targetProjectId: 1, diffStats: [{ path: 'src/a.ts' }], diffStatsSummary: { fileCount: 1 } });
    const nodes = [node('4', 'theirs'), node('5', 'other')];
    glab(`case "$*" in "config get token --host gitlab.example") echo glpat_stub ;; "config get token") ;; "api graphql "*) echo '${JSON.stringify({ data: { project: { mergeRequests: { nodes } } } })}' ;; *) exit 1 ;; esac`);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('merge request !4 (theirs)\n  same file: src/a.ts');
    expect(out).toContain('merge request !5 (other)\n  same file: src/a.ts');
    expect(out).toContain('!4: `glab` gave no head for it, so only its files were compared.');
    expect(out).toContain('!5: `glab` gave no head for it, so only its files were compared.');
    expect(out).not.toContain('its head is not in this clone');
  });

  it("names a merge request GitLab gives no head for by its files, beside the lines of the worktree on its branch", async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');
    const nodes = [{ iid: '4', diffHeadSha: null, sourceBranch: 'theirs', targetBranch: 'main', sourceProjectId: 1, targetProjectId: 1, diffStats: [{ path: 'src/a.ts' }], diffStatsSummary: { fileCount: 1 } }];
    glab(`case "$*" in "config get token --host gitlab.example") echo glpat_stub ;; "config get token") ;; "api graphql "*) echo '${JSON.stringify({ data: { project: { mergeRequests: { nodes } } } })}' ;; *) exit 1 ;; esac`);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)\n  same lines: src/a.ts 5\n\nmerge request !4 (theirs)\n  same file: src/a.ts`);
    expect(out).toContain('!4: `glab` gave no head for it, so only its files were compared.');
    expect(out.split('merge request !4')).toHaveLength(2);
  });

  it('says a merge request may share more when GitLab gives neither its head, its paths nor its file count', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    const nodes = [{ iid: '4', diffHeadSha: null, sourceBranch: 'theirs', targetBranch: 'main', sourceProjectId: 1, targetProjectId: 1, diffStats: null, diffStatsSummary: null }];
    glab(`case "$*" in "config get token --host gitlab.example") echo glpat_stub ;; "config get token") ;; "api graphql "*) echo '${JSON.stringify({ data: { project: { mergeRequests: { nodes } } } })}' ;; *) exit 1 ;; esac`);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('!4: `glab` may list fewer of its files than it changes, so it may share more than this says.');
    expect(out).not.toContain('not read');
  });

  it.each([
    ['errors beside its data', { data: { project: { mergeRequests: { nodes: [] } } }, errors: [{ message: '  diffStats timed out.  ' }] }, 'Open merge requests were not read: `glab api` answered with errors: diffStats timed out.'],
    ['a merge request it gave as null', { data: { project: { mergeRequests: { nodes: [null] } } } }, 'Open merge requests were not read: `glab api` answered with a merge request it did not give whole.'],
    ['a path it gave as null', { data: { project: { mergeRequests: { nodes: [{ iid: '4', diffHeadSha: 'f'.repeat(40), sourceBranch: 'theirs', targetBranch: 'main', sourceProjectId: 1, targetProjectId: 1, diffStats: [null], diffStatsSummary: { fileCount: 1 } }] } } } }, 'Open merge requests were not read: `glab api` answered with a merge request it did not give whole.'],
  ])('names the merge requests as not read, and not the mainline, when `glab api` answers with %s', async (_, answer, said) => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    glab(`case "$*" in "config get token --host gitlab.example") echo glpat_stub ;; "config get token") ;; "api graphql "*) echo '${JSON.stringify(answer)}' ;; *) exit 1 ;; esac`);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain(said);
    expect(out).not.toContain('could not be read');
  });

  it('names the merge requests as not read when `glab api` finds no such project', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    glab('case "$*" in "config get token --host gitlab.example") echo glpat_stub ;; "config get token") ;; "api "*) echo \'{"data":{"project":null}}\' ;; *) exit 1 ;; esac');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('Open merge requests were not read: `glab api` answered without the open merge requests of acme/app.');
  });

  it('names the merge requests as not read when `glab api` answers with something that is not its JSON', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    glab('case "$*" in "config get token --host gitlab.example") echo glpat_stub ;; "config get token") ;; "api "*) echo "<html>502 Bad Gateway</html>" ;; *) exit 1 ;; esac');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('Open merge requests were not read: `glab api` answered without the open merge requests of acme/app.');
  });
});
