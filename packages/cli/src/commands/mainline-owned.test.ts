import { execFileSync } from 'node:child_process';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { snapshotTree } from '@variance-authority/sense/record-location';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { leftToMainline, pastRecord } from './mainline-owned.js';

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
  dir = await realpath(await mkdtemp(join(tmpdir(), 'mainline-owned-')));
  git('init', '--quiet', '-b', 'main');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('a checkout whose merge base is past its record', () => {
  it.each([
    ['', undefined],
    [', with `diff.orderFile` naming a missing file', 'missing-order'],
  ])('is parted into its own files and the mainline\'s, and not where its own run made the record%s', async (_, orderFile) => {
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
      expect(await pastRecord(dir, recorded, snapshot)).toEqual({ fork: recorded, base, ours: ['README.md'], theirs: ['total.ts'], added: [] });
      expect(await pastRecord(dir, own, snapshot)).toBeUndefined();
    } finally {
      snapshot.close();
    }
  });

  it('leaves nothing to the mainline when its commits reach no test, or when no test is recorded whole and the suite runs', () => {
    const owned = { past: { fork: 'c'.repeat(40), base: 'd'.repeat(40), ours: ['README.md'], theirs: ['total.ts'], added: [] }, added: [] };
    const narrowing = { whole: ['test/total.test.ts'], entered: [], unread: [], stale: [] };

    expect(leftToMainline(narrowing, [], owned)).toBeUndefined();
    expect(leftToMainline({ ...narrowing, whole: [] }, [], { ...owned, added: ['test/added.test.ts'] })).toBeUndefined();
  });
});
