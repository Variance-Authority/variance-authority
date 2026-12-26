import { execFileSync } from 'node:child_process';
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { relationsOf } from '@variance-authority/core/relate';
import { snapshotTree } from '@variance-authority/sense/record-location';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PUSH } from './mainline-fixture.js';
import { leftToMainline, ownChange, pastRecord } from './mainline-owned.js';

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
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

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
      expect(await pastRecord(dir, recorded, snapshot)).toEqual({
        recorded, fork: recorded, base, ours: ['README.md'], theirs: ['total.ts'], added: [], apart: ['total.ts'],
        diff: expect.stringContaining('+# Total'),
      });
      expect(await pastRecord(dir, own, snapshot)).toBeUndefined();
    } finally {
      snapshot.close();
    }
  });

  it.each([
    ['the share section does not parse', () => writeFile(join(dir, 'variance.config.json'), '{ "share": { "kind": "nowhere" } }\n')],
    ['git finds no commit the record shares with the mainline', async () => {
      git('checkout', '--quiet', '--orphan', 'apart');
      return commit('total.ts', 'export const total = 3;\n');
    }],
  ])('is not parted when %s', async (_, arrange) => {
    const recorded = await commit('total.ts', 'export const total = 1;\n');
    const base = await commit('total.ts', 'export const total = 2;\n');
    git('update-ref', 'refs/remotes/origin/main', base);
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    const apart = await arrange();
    git('checkout', '--quiet', '-B', 'mine', base);
    await commit('README.md', '# Total\n');
    const snapshot = snapshotTree(dir);
    if ('unwritten' in snapshot) throw new Error(snapshot.unwritten);

    try {
      expect(await pastRecord(dir, apart ?? recorded, snapshot)).toBeUndefined();
    } finally {
      snapshot.close();
    }
  });

  it.each([
    ['the mainline\'s nightly run on GitHub', ['main'], { ...PUSH, GITHUB_EVENT_NAME: 'schedule' }, false],
    ['the mainline\'s run on another host, which checks a commit out', ['--detach'], {}, false],
    ['a person on the mainline', ['main'], {}, false],
    ['a person on a branch with no commit yet', ['-b', 'mine'], {}, true],
    ['a branch with no commit yet, on GitHub', ['-b', 'mine'], { ...PUSH, GITHUB_REF_NAME: 'mine' }, true],
  ])('at the merge base with a file git does not hold, asked by %s, is parted only on a branch of its own', async (_, checkout, env, parted) => {
    for (const name of [...Object.keys(PUSH), 'GITHUB_HEAD_REF']) vi.stubEnv(name, undefined);
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
    const recorded = await commit('total.ts', 'export const total = 1;\n');
    const base = await commit('total.ts', 'export const total = 2;\n');
    git('update-ref', 'refs/remotes/origin/main', base);
    git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    git('checkout', '--quiet', ...checkout);
    await writeFile(join(dir, 'generated.txt'), 'built\n');
    const snapshot = snapshotTree(dir);
    if ('unwritten' in snapshot) throw new Error(snapshot.unwritten);

    try {
      expect((await pastRecord(dir, recorded, snapshot))?.ours).toEqual(parted ? ['generated.txt'] : undefined);
    } finally {
      snapshot.close();
    }
  });

  it('owns no part it can name when a job moved a lockfile nobody can compare', async () => {
    await commit('package-lock.json', '{ "lockfileVersion": 3, "packages": {} }\n');
    const base = await commit('total.ts', 'export const total = 2;\n');
    await writeFile(join(dir, 'package-lock.json'), '{');
    const past = { fork: base, base, ours: ['package-lock.json'], theirs: ['total.ts'], added: [] };

    expect(await ownChange(dir, undefined, undefined, relationsOf({ relations: [] }), past, { diff: '', groups: [], job: true })).toBeUndefined();
  });

  it('names its own part beside a group of its tests git could not diff', async () => {
    const base = await commit('total.ts', 'export const total = 2;\n');
    const past = { fork: base, base, ours: ['README.md'], theirs: ['total.ts'], added: [], apart: [], diff: '' };
    const stand = { commit: base, tests: ['test/total.test.ts'], changed: [], whole: [] };

    const own = await ownChange(dir, undefined, undefined, relationsOf({ relations: [] }), past, { diff: '', groups: [{ stand, changed: ['README.md', 'total.ts'] }] });

    expect([...own!.change.lines.keys()]).toEqual(['README.md']);
  });

  it('owns a lockfile nobody can compare beside what else it changed, and leaves the mainline its own', async () => {
    await commit('package-lock.json', '{ "lockfileVersion": 3, "packages": {} }\n');
    const base = await commit('total.ts', 'export const total = 2;\n');
    await writeFile(join(dir, 'package-lock.json'), '{');
    const past = { fork: base, base, ours: ['README.md', 'package-lock.json'], theirs: ['total.ts'], added: [], apart: [], diff: '' };
    const diff = ['README.md', 'package-lock.json', 'total.ts'].map((file) => `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n-a\n+b\n`).join('');

    const own = await ownChange(dir, undefined, undefined, relationsOf({ relations: [] }), past, { diff, groups: [] });

    expect([...own!.change.lines.keys()]).toEqual(['README.md', 'package-lock.json']);
  });

  it('owns whole a file its tests ran over an edit of and it then undid, and not one the mainline changed', async () => {
    const base = await commit('total.ts', 'export const total = 2;\n');
    await commit('README.md', '# Total\n');
    const past = { fork: base, base, ours: ['README.md'], theirs: ['total.ts'], added: [], apart: [], diff: '' };
    const undid = (file: string) => `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -3 +3 @@\n-edited\n+undone\n`;
    const stand = { commit: base, tests: ['test/total.test.ts'], changed: [], whole: [] };
    const groups = [{ stand, diff: undid('tax.ts') + undid('total.ts'), changed: ['tax.ts', 'total.ts'], undone: ['tax.ts', 'total.ts'] }];

    const own = await ownChange(dir, undefined, undefined, relationsOf({ relations: [] }), past, { diff: '', groups });

    expect(own?.change.lines).toEqual(new Map([['README.md', []], ['tax.ts', []]]));
  });

  it('leaves nothing to the mainline when its commits reach no test, or when no test is recorded whole and the suite runs', () => {
    const owned = { past: { fork: 'c'.repeat(40), base: 'd'.repeat(40), ours: ['README.md'], theirs: ['total.ts'], added: [] }, added: [] };
    const narrowing = { whole: ['test/total.test.ts'], entered: [], unread: [], stale: [] };

    expect(leftToMainline(narrowing, [], owned)).toBeUndefined();
    expect(leftToMainline({ ...narrowing, whole: [] }, [], { ...owned, added: ['test/added.test.ts'] })).toBeUndefined();
  });
});
