import { execFileSync } from 'node:child_process';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapshotTree } from '@variance-authority/sense/record-location';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ownChange, pastRecord } from './select-mainline.js';

let dir: string;
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@example.test', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
const commit = async (file: string, text: string) => {
  await writeFile(join(dir, file), text);
  git('add', file);
  git('commit', '--quiet', '-m', `writes ${file}`);
  return git('rev-parse', 'HEAD');
};

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'select-mainline-')));
  git('init', '--quiet', '-b', 'main');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('a checkout whose mainline is past the record', () => {
  it.each([
    ['', undefined],
    [', with `diff.orderFile` naming a missing file', 'missing-order'],
  ])('is one past a record in its merge base\'s history, and not past a record its own run made%s', async (_, orderFile) => {
    const recorded = await commit('total.ts', 'export const total = 1;\n');
    const base = await commit('total.ts', 'export const total = 2;\n');
    git('update-ref', 'refs/remotes/origin/main', base);
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    git('checkout', '--quiet', '-b', 'mine');
    const own = await commit('README.md', '# Total\n');
    const snapshot = snapshotTree(dir);
    if ('unwritten' in snapshot) throw new Error(snapshot.unwritten);
    if (orderFile !== undefined) git('config', 'diff.orderFile', join(dir, orderFile));

    try {
      expect(await pastRecord(dir, recorded, snapshot, true)).toEqual({ recorded, base, own: ['README.md'], there: ['README.md'], added: [] });
      expect(await pastRecord(dir, own, snapshot, true)).toBeUndefined();
    } finally {
      snapshot.close();
    }
  });

  it('is one with files and no commit of its own only outside CI, where a step may have written them', async () => {
    const recorded = await commit('total.ts', 'export const total = 1;\n');
    const base = await commit('total.ts', 'export const total = 2;\n');
    git('update-ref', 'refs/remotes/origin/main', base);
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    await writeFile(join(dir, 'README.md'), '# Total\n');
    const snapshot = snapshotTree(dir);
    if ('unwritten' in snapshot) throw new Error(snapshot.unwritten);

    try {
      expect((await pastRecord(dir, recorded, snapshot, false))?.own).toEqual(['README.md']);
      expect(await pastRecord(dir, recorded, snapshot, true)).toBeUndefined();
    } finally {
      snapshot.close();
    }
  });

  it('keeps every test in the checkout when the record is gone before it is asked what the checkout\'s change reaches', async () => {
    await commit('other.ts', 'export const other = 1;\n');
    const relations = relationsOfFiles([{ file: 'other.ts' }]);

    const past = { recorded: 'c'.repeat(40), base: 'd'.repeat(40), own: ['other.ts'], there: ['other.ts'], added: [] };

    expect(await ownChange({ here: dir, root: dir, suite: undefined, at: join(dir, 'gone.sqlite'), relations }, past, [], [])).toBeUndefined();
  });
});
