import { execFileSync } from 'node:child_process';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapshotTree } from '@variance-authority/sense/record-location';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { leftToMainline, pastRecord, reachedByOwn } from './select-mainline.js';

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
      expect(await pastRecord(dir, recorded, snapshot)).toEqual({ recorded, base, own: ['README.md'], data: ['README.md'], landed: ['total.ts'], added: [] });
      expect(await pastRecord(dir, own, snapshot)).toBeUndefined();
    } finally {
      snapshot.close();
    }
  });

  it('keeps every test in the checkout when the record is gone before it is asked what the checkout\'s change reaches', async () => {
    await commit('other.ts', 'export const other = 1;\n');
    const past = { recorded: 'c'.repeat(40), base: 'd'.repeat(40), own: ['other.ts'], data: [], landed: ['total.ts'], added: [] };
    const relations = relationsOfFiles([{ file: 'other.ts' }]);

    expect(await reachedByOwn({ here: dir, root: dir, suite: undefined, at: join(dir, 'gone.sqlite'), relations }, past.own, past)).toBeUndefined();
  });

  it('leaves nothing to the mainline when its commits reach no test, or when no test is recorded whole and the suite runs', () => {
    const onlyData = { recorded: 'c'.repeat(40), base: 'd'.repeat(40), own: ['README.md'], data: ['README.md'], landed: [], added: [] };
    const narrowing = { whole: ['test/total.test.ts'], entered: [], unread: [], stale: [] };

    expect(leftToMainline(narrowing, onlyData)).toBeUndefined();
    expect(leftToMainline({ ...narrowing, whole: [] }, { ...onlyData, added: ['test/added.test.ts'] })).toBeUndefined();
  });
});
