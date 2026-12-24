import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sourceOf } from './push-source.js';

/** What a push can say about where its build came from, over a real checkout and a CI job's environment. */

const REPOSITORY = 'https://github.example/shop/front';
const RUN = `${REPOSITORY}/actions/runs/9`;
const ACTIONS = {
  GITHUB_ACTIONS: 'true',
  GITHUB_SERVER_URL: 'https://github.example',
  GITHUB_REPOSITORY: 'shop/front',
  GITHUB_RUN_ID: '9',
  GITHUB_EVENT_NAME: 'push',
};

function checkout(message: string): { readonly root: string; readonly commit: string } {
  const root = mkdtempSync(join(tmpdir(), 'va-push-source-'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  git('commit', '-q', '--allow-empty', '-m', message);
  return { root, commit: git('rev-parse', 'HEAD') };
}

describe('where a pushed build came from', () => {
  it('on a branch, is the title of its commit, the repository and the run', async () => {
    const { root, commit } = checkout('Round the corners\n\nA body nobody titles a build with.');

    expect(await sourceOf(ACTIONS, commit, root)).toEqual({ title: 'Round the corners', repository: REPOSITORY, run: RUN });
  });

  it('names the pull request of the merge GitHub titled', async () => {
    const { root, commit } = checkout('Merge pull request #95 from shop/corners\n\nRound the corners');

    expect((await sourceOf(ACTIONS, commit, root))?.pull).toBe(95);
  });

  it('reads no pull request out of a number somebody typed', async () => {
    const { root, commit } = checkout('Round the corners (#95)');

    expect(await sourceOf(ACTIONS, commit, root)).toEqual({ title: 'Round the corners (#95)', repository: REPOSITORY, run: RUN });
  });

  it.each(['pull_request', 'pull_request_target'])(
    'on a %s run, is the pull request of the event, and no title for a merge nobody pushed',
    async (event) => {
      const { root, commit } = checkout('Merge 1111111 into 2222222');
      const path = join(root, 'event.json');
      writeFileSync(path, JSON.stringify({ pull_request: { number: 95 } }));

      expect(await sourceOf({ ...ACTIONS, GITHUB_EVENT_NAME: event, GITHUB_EVENT_PATH: path }, commit, root)).toEqual({
        repository: REPOSITORY,
        pull: 95,
        run: RUN,
      });
    },
  );

  it('outside GitHub Actions, is the title alone', async () => {
    const { root, commit } = checkout('Round the corners');

    expect(await sourceOf({}, commit, root)).toEqual({ title: 'Round the corners' });
  });

  it('is nothing where neither git nor the environment can say', async () => {
    const { root } = checkout('Round the corners');

    expect(await sourceOf({}, 'f'.repeat(40), root)).toBeUndefined();
  });
});
