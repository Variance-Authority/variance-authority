import { existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { reverted } from '../../../../tools/variance-action-revert-steps.js';
import { committedCheckout } from './committed-checkout.fixture.js';
import { culpritFixture } from './culprit.fixture.js';
import { git } from './review-fixture.js';

const { history, ask } = culpritFixture();

const TOTAL = 'test/total.mjs';
const sum = (text: string) => `export const total = (a, b) => ${text};\n`;
const note = (n: number) => ({ [`notes/${n}.md`]: String(n) });
const FILES = {
  'src/total.mjs': sum('a + b'),
  [TOTAL]: "import { total } from '../src/total.mjs';\nif (total(2, 3) !== 5) process.exit(1);\n",
  'test/other.mjs': '',
};
const CASES = [
  { file: TOTAL, name: 'adds', ended: 'failed', entered: ['src/total.mjs'] },
  { file: 'test/other.mjs', name: 'stands', ended: 'passed' },
];

const named = (...commits: readonly string[]) => ({
  out: JSON.stringify({
    verdicts: commits.map((commit) => ({ kind: 'commit', commit, text: `commit: ${commit.slice(0, 12)} two\n  test/a fails with it (3 of 3 failed)\n` })),
    ran: 'Ran 1 test file.',
  }),
  code: 0,
});

/** A repository whose second commit is the break, with `message` as all it says. */
async function broken(message = 'two'): Promise<{ readonly root: string; readonly broke: string }> {
  const root = await committedCheckout('va-mainline-', { 'total.txt': '1\n' });
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'total.txt'), '2\n');
  git(root, ['commit', '--quiet', '-am', message]);
  return { root, broke: git(root, ['rev-parse', 'HEAD']) };
}

describe('Variance-Authority/action/revert', () => {
  it('opens one revert of the merge that broke a test only the main branch runs, with later merges on top', async () => {
    const { root, commits } = await history(FILES, [note(1), note(2), { 'src/total.mjs': sum('a - b') }, note(4), note(5), note(6)]);
    const { out, code } = await ask({ root, commits }, CASES, { format: 'json' });
    const broke = git(root, ['log', '--format=%H', '--grep=^change 3$']);

    const { status, opened: [pull, ...others], remote } = await reverted({ root, culprit: { out, code } });

    expect({ status, others }).toEqual({ status: 0, others: [] });
    expect(pull).toMatchObject({ title: 'Revert "change 3"', head: `variance/revert-${broke}`, base: 'main' });
    expect(pull!.body).toContain(`${remote.replace(/\.git$/, '')}/actions/runs/9`);
    expect(pull!.body).toContain(`    commit: ${broke.slice(0, 12)} change 3\n      ${TOTAL} fails with it`);
    expect(git(remote, ['diff', '--name-only', 'main', pull!.head])).toBe('src/total.mjs');
    expect(git(remote, ['show', `${pull!.head}:src/total.mjs`])).toBe(sum('a + b').trim());
  }, 60_000);

  it('opens one revert when two merges broke tests, and says the other waits for it', async () => {
    const { root, broke } = await broken();
    await writeFile(join(root, 'other.txt'), '1\n');
    git(root, ['add', '-A']);
    git(root, ['commit', '--quiet', '-m', 'three']);
    const too = git(root, ['rev-parse', 'HEAD']);

    const { opened, summary } = await reverted({ root, culprit: named(broke, too) });

    expect(opened.map(({ head }) => head)).toEqual([`variance/revert-${broke}`]);
    expect(summary).toContain(`https://github.test/o/r/pull/70 is an open revert, and one is open at a time, so ${too.slice(0, 12)} waits`);
  }, 30_000);

  it.each([
    ['holds back', 'of this repository', undefined, 0],
    ['does not hold back', 'from a fork', 'someone/r', 1],
  ])('%s the revert behind an open one %s, past the first page of pull requests', async (_, __, fork, count) => {
    const { root, broke } = await broken();
    const others = Array.from({ length: 100 }, (___, at) => ({ number: at + 100, head: `change-${at}`, state: 'open' as const }));
    const revert = { number: 12, head: `variance/revert-${'a'.repeat(40)}`, state: 'open' as const, ...(fork === undefined ? {} : { fork }) };

    expect((await reverted({ root, culprit: named(broke), pulls: [...others, revert] })).opened).toHaveLength(count);
  }, 30_000);

  it('reads the history a job that checked out one commit left behind', async () => {
    const { root, broke } = await broken();
    await writeFile(join(root, 'other.txt'), '1\n');
    git(root, ['add', '-A']);
    git(root, ['commit', '--quiet', '-m', 'three']);

    expect((await reverted({ root, culprit: named(broke), shallow: true })).opened).toMatchObject([{ head: `variance/revert-${broke}` }]);
  }, 30_000);

  it('reverts everything a merge commit brought in', async () => {
    const { root } = await broken();
    git(root, ['checkout', '--quiet', '-b', 'feature']);
    for (const name of ['one', 'two']) {
      await writeFile(join(root, `${name}.txt`), name);
      git(root, ['add', '-A']);
      git(root, ['commit', '--quiet', '-m', name]);
    }
    git(root, ['checkout', '--quiet', 'main']);
    git(root, ['merge', '--quiet', '--no-ff', '-m', 'Merge feature', 'feature']);

    const { opened: [pull], remote } = await reverted({ root, culprit: named(git(root, ['rev-parse', 'HEAD'])) });

    expect(git(remote, ['diff', '--name-status', 'main', pull!.head])).toBe('D\tone.txt\nD\ttwo.txt');
  }, 30_000);

  it('names the file a revert conflicts in, and opens nothing', async () => {
    const { root, broke } = await broken();
    await writeFile(join(root, 'total.txt'), '3\n');
    git(root, ['commit', '--quiet', '-am', 'three']);

    const { status, opened, summary } = await reverted({ root, culprit: named(broke) });

    expect({ status, opened }).toEqual({ status: 0, opened: [] });
    expect(summary).toContain('conflicts with later work in total.txt');
    expect(git(root, ['worktree', 'list']).split('\n')).toHaveLength(1);
  }, 30_000);

  it.each([
    'Revert "feat: add it" (#13)',
    'revert: take the cache out',
    'revert(cli)!: take the cache out',
  ])('leaves a merge that is itself a revert to a person, by its title: %s', async (title) => {
    const { root, broke } = await broken(title);

    const { opened, summary } = await reverted({ root, culprit: named(broke) });

    expect(opened).toEqual([]);
    expect(summary).toContain(`${broke.slice(0, 12)} is itself a revert`);
  }, 30_000);

  it.each([
    'Merge pull request #13 from acme/no-cache\n\nRevert "feat: add it"',
    'Revert "feat: add it" (#13)',
  ])('leaves a revert written by hand to a person, by the title its merge commit holds: %j', async (message) => {
    const { root } = await broken();
    git(root, ['checkout', '--quiet', '-b', 'no-cache', 'HEAD^']);
    await writeFile(join(root, 'cache.txt'), 'off\n');
    git(root, ['add', 'cache.txt']);
    git(root, ['commit', '--quiet', '-m', 'take the cache out']);
    git(root, ['checkout', '--quiet', 'main']);
    git(root, ['merge', '--quiet', '--no-ff', '-m', message, 'no-cache']);
    const merge = git(root, ['rev-parse', 'HEAD']);

    const { opened, summary } = await reverted({ root, culprit: named(merge) });

    expect(opened).toEqual([]);
    expect(summary).toContain(`${merge.slice(0, 12)} is itself a revert`);
  }, 30_000);

  it.each([
    ['brings a change back', `Reapply "feat: add it" (#14)\n\nThis reverts commit ${'a'.repeat(40)}.`],
    ['reverts a revert', `Revert "Revert "feat: add it""\n\nThis reverts commit ${'a'.repeat(40)}.`],
    ['lists a revert among its commits', `feat: add it (#15)\n\n* first try\n\n* Revert "first try"\n\nThis reverts commit ${'a'.repeat(40)}.\n\n* second try`],
  ])('reverts a merge that %s', async (_, message) => {
    const { root, broke } = await broken(message);

    expect((await reverted({ root, culprit: named(broke) })).opened).toHaveLength(1);
  }, 30_000);

  it('leaves a merge a release holds to a person, and names the release', async () => {
    const { root, broke } = await broken();
    git(root, ['tag', 'v1.0.0']);

    const { opened, summary } = await reverted({ root, culprit: named(broke) });

    expect(opened).toEqual([]);
    expect(summary).toContain(`${broke.slice(0, 12)} is in v1.0.0`);
  }, 30_000);

  it('runs none of the hooks the job installed', async () => {
    const { root, broke } = await broken();
    const ran = join(root, '.git', 'ran');
    for (const hook of ['post-checkout', 'pre-push']) await writeFile(join(root, '.git', 'hooks', hook), `#!/bin/sh\necho ${hook} >> "${ran}"\n`, { mode: 0o755 });

    expect((await reverted({ root, culprit: named(broke) })).opened).toHaveLength(1);
    expect(existsSync(ran)).toBe(false);
  }, 30_000);

  it.each([
    ["the workflow's own token", {}, true],
    ["an app's token", { 'github-token': 'app' }, false],
  ])('says whether the checks wait for approval, opened with %s', async (_, inputs, waits) => {
    const { root, broke } = await broken();

    const { opened: [pull], summary } = await reverted({ root, culprit: named(broke), inputs });

    expect([pull!.body, summary].map((text) => text.includes('write access approves them'))).toEqual([waits, waits]);
  }, 30_000);

  it('fails with the permissions it needs when GitHub refuses the pull request, and opens it on the next run', async () => {
    const { root, broke } = await broken();

    const { status, printed } = await reverted({ root, culprit: named(broke), refuses: 403 });

    expect(status).toBe(2);
    expect(printed).toContain('Allow GitHub Actions to create and approve pull requests');
    git(root, ['branch', `variance/revert-${broke}`, 'main']);
    expect((await reverted({ root, culprit: named(broke) })).opened).toHaveLength(1);
  }, 30_000);

  it.each([
    ['cannot read the run', { out: '', code: 2 }, ''],
    ['never started', { out: '', code: 1 }, 'gave no answer'],
    ['answers in words', { out: 'No test failed.\n', code: 0 }, 'gave no answer'],
  ])('fails, and opens nothing, when `culprit` %s', async (_, culprit, says) => {
    const { root } = await broken();

    expect(await reverted({ root, culprit })).toMatchObject({ status: 2, opened: [], printed: expect.stringContaining(says) });
  }, 30_000);

  it('asks nothing in the run of a pull request', async () => {
    const { root, broke } = await broken();

    const { status, printed, asked } = await reverted({ root, culprit: named(broke), ref: 'refs/pull/12/merge' });

    expect({ status, asked }).toEqual({ status: 2, asked: '' });
    expect(printed).toContain("github.ref == 'refs/heads/main'");
  }, 30_000);

  it('hands `culprit` the records, the setup and the test command it was given', async () => {
    const { root, broke } = await broken();

    const { asked } = await reverted({ root, culprit: named(broke), inputs: { records: 'variance-record-*', setup: 'npm ci' } });

    expect(asked).toBe('culprit --run 9 --format json --records variance-record-* --setup npm ci -- run-tests {files}');
  }, 30_000);
});
