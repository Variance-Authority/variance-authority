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
  it('on a branch, is the title of its commit, and where that commit and the run are', async () => {
    const { root, commit } = checkout('Round the corners\n\nA body nobody titles a build with.');

    expect(await sourceOf(ACTIONS, commit, root)).toEqual({ title: 'Round the corners', commit: `${REPOSITORY}/commit/${commit}`, run: RUN });
  });

  it('names the pull request of the merge GitHub titled', async () => {
    const { root, commit } = checkout('Merge pull request #95 from shop/corners\n\nRound the corners');

    expect((await sourceOf(ACTIONS, commit, root))?.pull).toEqual({ number: 95, address: `${REPOSITORY}/pull/95` });
  });

  it('leads to the attempt that pushed, where one run made two builds', async () => {
    const { root, commit } = checkout('Round the corners');

    expect((await sourceOf({ ...ACTIONS, GITHUB_RUN_ATTEMPT: '2' }, commit, root))?.run).toBe(`${RUN}/attempts/2`);
  });

  it.each(['0', '99999999999999999999'])('sends no pull request numbered %s, which a deployment would refuse', async (number) => {
    const { root, commit } = checkout(`Merge pull request #${number} from shop/corners`);

    expect(await sourceOf(ACTIONS, commit, root)).not.toHaveProperty('pull');
  });

  it('reads no pull request out of a number somebody typed', async () => {
    const { root, commit } = checkout('Round the corners (#95)');

    expect(await sourceOf(ACTIONS, commit, root)).not.toHaveProperty('pull');
  });

  it.each([
    ['pull_request', 'Merge 1111111 into 2222222'],
    ['pull_request_target', 'Merge pull request #94 from shop/base'],
  ])(
    'on a %s run, is the pull request of the event, and not the commit CI checked out',
    async (event, message) => {
      const { root, commit } = checkout(message);
      const path = join(root, 'event.json');
      writeFileSync(path, JSON.stringify({ pull_request: { number: 95 } }));

      const env = { ...ACTIONS, GITHUB_EVENT_NAME: event, GITHUB_EVENT_PATH: path, GITHUB_SHA: commit };
      expect(await sourceOf(env, commit, root)).toEqual({
        commit: `${REPOSITORY}/commit/${commit}`,
        pull: { number: 95, address: `${REPOSITORY}/pull/95` },
        run: RUN,
      });
    },
  );

  describe('on a pull request run told which commit it is of', () => {
    const told = (root: string, head: string) => {
      const path = join(root, 'event.json');
      writeFileSync(path, JSON.stringify({ pull_request: { number: 95, head: { sha: head } } }));
      return { ...ACTIONS, GITHUB_EVENT_NAME: 'pull_request', GITHUB_EVENT_PATH: path, GITHUB_SHA: 'f'.repeat(40) };
    };

    it('is the title of the head commit, and its pull request', async () => {
      const { root, commit } = checkout('Round the corners');

      expect(await sourceOf(told(root, commit), commit, root)).toMatchObject({ title: 'Round the corners', pull: { number: 95 } });
    });

    it('is not the pull request of the run, when the commit is neither its head nor what CI checked out', async () => {
      const { root, commit } = checkout('Merge pull request #94 from shop/base');

      expect((await sourceOf(told(root, 'e'.repeat(40)), commit, root))?.pull?.number).toBe(94);
    });
  });

  it('outside GitHub Actions, is the title alone, even of a merge', async () => {
    const { root, commit } = checkout('Merge pull request #95 from shop/corners');

    expect(await sourceOf({}, commit, root)).toEqual({ title: 'Merge pull request #95 from shop/corners' });
  });

  it('is nothing where neither git nor the environment can say', async () => {
    const { root } = checkout('Round the corners');

    expect(await sourceOf({}, 'f'.repeat(40), root)).toBeUndefined();
  });
});
