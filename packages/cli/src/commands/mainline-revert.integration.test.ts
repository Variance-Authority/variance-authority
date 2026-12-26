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

const named = (commit: string) => ({ out: `commit: ${commit.slice(0, 12)} two\n  test/a fails with it (3 of 3 failed)\n\n`, code: 0 });

/** A repository whose second commit is the break. */
async function broken(): Promise<{ readonly root: string; readonly broke: string }> {
  const root = await committedCheckout('va-mainline-', { 'total.txt': '1\n' });
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'total.txt'), '2\n');
  git(root, ['commit', '--quiet', '-am', 'two']);
  return { root, broke: git(root, ['rev-parse', 'HEAD']) };
}

describe('Variance-Authority/action/revert', () => {
  it('opens one revert of the merge that broke a test only the main branch runs, with later merges on top', async () => {
    const { root, commits } = await history(FILES, [note(1), note(2), { 'src/total.mjs': sum('a - b') }, note(4), note(5), note(6)]);
    const { out, code } = await ask({ root, commits }, CASES, {});
    const broke = git(root, ['log', '--format=%H', '--grep=^change 3$']);

    const { status, opened: [pull, ...others], remote } = await reverted({ root, culprit: { out, code } });

    expect({ status, others }).toEqual({ status: 0, others: [] });
    expect(pull).toMatchObject({ title: 'Revert "change 3"', head: `variance/revert-${broke}`, base: 'main' });
    expect(pull!.body).toContain('https://github.test/o/r/actions/runs/9');
    expect(pull!.body).toContain(`    commit: ${broke.slice(0, 12)} change 3\n      ${TOTAL} fails with it`);
    expect(git(remote, ['diff', '--name-only', 'main', pull!.head])).toBe('src/total.mjs');
    expect(git(remote, ['show', `${pull!.head}:src/total.mjs`])).toBe(sum('a + b').trim());
  }, 60_000);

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

  it('stops at a run `culprit` cannot read', async () => {
    const { root } = await broken();

    expect(await reverted({ root, culprit: { out: '', code: 2 } })).toMatchObject({ status: 2, opened: [] });
  }, 30_000);

  it('hands `culprit` the records, the setup and the test command it was given', async () => {
    const { root, broke } = await broken();

    const { asked } = await reverted({ root, culprit: named(broke), inputs: { records: 'variance-record-*', setup: 'npm ci' } });

    expect(asked).toBe('culprit --run 9 --records variance-record-* --setup npm ci -- run-tests {files}');
  }, 30_000);
});
