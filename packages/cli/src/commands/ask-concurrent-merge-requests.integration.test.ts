import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asked, edit, gh, glab, home, mergeRequests, primary, worktree } from './ask-concurrent.fixture.js';

/** `variance ask concurrent` over the open merge requests a stub `glab` lists, when the mainline's remote is on a GitLab host. */

describe('variance ask concurrent, with merge requests', () => {
  it('names a merge request that changes a file this change does, read through `glab` from the host it is logged in to', async () => {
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
    expect(readFileSync(join(home, 'glab-asked'), 'utf8')).toContain('api --hostname gitlab.example projects/acme%2Fapp/merge_requests?state=opened');
  });

  it('reads the merge requests of the host `glab` names as its own, without a login there', async () => {
    const root = primary('git@gitlab.com:acme/group/app.git');
    const mine = worktree(root, 'mine');
    mergeRequests('elsewhere.example', [{ iid: 3, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('merge request !3 (theirs)\n  same file: src/a.ts');
    expect(readFileSync(join(home, 'glab-asked'), 'utf8')).toContain('api --hostname gitlab.com projects/acme%2Fgroup%2Fapp/merge_requests?state=opened');
  });

  it('keeps the port of an HTTPS remote in the host `glab` is asked about', async () => {
    const root = primary('https://gitlab.example.com:8443/acme/app.git');
    const mine = worktree(root, 'mine');
    mergeRequests('gitlab.example.com:8443', [{ iid: 4, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] }]);
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).toContain('merge request !4 (theirs)\n  same file: src/a.ts');
    expect(readFileSync(join(home, 'glab-asked'), 'utf8')).toContain('api --hostname gitlab.example.com:8443 projects/acme%2Fapp/merge_requests?state=opened');
  });

  it('answers the worktrees and names the merge requests as not read when `glab` owns the host and its API fails', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    const theirs = worktree(root, 'theirs');
    glab('case "$*" in "auth status --hostname gitlab.example") exit 0 ;; *) exit 1 ;; esac');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');
    edit(theirs, 'src/a.ts', 5, 'export const line5 = 500;');

    const out = await asked(mine);
    expect(out).toContain(`worktree ${theirs} (theirs)`);
    expect(out).toContain('Open merge requests were not read: `glab api` failed (exit 1).');
  });

  it('names the merge requests as not read when `glab` lists them and fails to give one\'s diffs', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    mergeRequests('gitlab.example', [{ iid: 4, sha: 'f'.repeat(40), source_branch: 'theirs', target_branch: 'main', paths: ['src/a.ts'] }]);
    rmSync(join(home, 'diffs-4.json'));
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    const out = await asked(mine);
    expect(out).not.toContain('merge request !4');
    expect(out).toContain('Open merge requests were not read: `glab api` failed (exit 1).');
    expect(readFileSync(join(home, 'glab-asked'), 'utf8')).toContain('projects/acme%2Fapp/merge_requests/4/diffs');
  });

  it('names the merge requests as not read when `glab api` answers with something that is not its JSON', async () => {
    const root = primary('https://gitlab.example/acme/app.git');
    const mine = worktree(root, 'mine');
    glab('case "$*" in "auth status --hostname gitlab.example") exit 0 ;; "api "*) echo "<html>502 Bad Gateway</html>" ;; *) exit 1 ;; esac');
    edit(mine, 'src/a.ts', 5, 'export const line5 = 50;');

    expect(await asked(mine)).toContain('Open merge requests were not read: `glab api` answered with something that is not its JSON.');
  });
});
