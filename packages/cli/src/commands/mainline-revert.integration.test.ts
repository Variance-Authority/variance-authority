import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, onTestFinished } from 'vitest';
import { reverted, revertOf } from '../../../../tools/variance-action-revert-steps.js';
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

    const { status, opened: [pull, ...others] } = await reverted({ root, culprit: { out, code } });

    expect({ status, others }).toEqual({ status: 0, others: [] });
    expect(pull!.merge).toBe(broke);
    expect(pull!.body).toContain('https://github.test/o/r/actions/runs/9');
    expect(pull!.body).toContain(`which brought in ${broke}.`);
    expect(pull!.body).toContain(`    commit: ${broke.slice(0, 12)} change 3\n      ${TOTAL} fails with it`);
  }, 60_000);

  it('opens one revert when two merges broke tests, and says what is left to judge and that the other waits for it', async () => {
    const { root, broke } = await broken();
    await writeFile(join(root, 'other.txt'), '1\n');
    git(root, ['add', '-A']);
    git(root, ['commit', '--quiet', '-m', 'three']);
    const too = git(root, ['rev-parse', 'HEAD']);

    const { opened, summary } = await reverted({ root, culprit: named(broke, too) });
    const left = 'Left to judge: whether to merge this revert, which takes the change out of `main`, or close it, which keeps the change. A closed revert is not opened again.';

    expect(opened.map(({ merge }) => merge)).toEqual([broke]);
    expect(opened[0]!.body).toContain(left);
    expect(summary).toContain(`https://github.test/o/r/pull/70 reverts ${broke.slice(0, 12)}. ${left}`);
    expect(summary).toContain(`https://github.test/o/r/pull/70 is an open revert, and one is open at a time, so ${too.slice(0, 12)} waits`);
  }, 30_000);

  it.each([
    ['holds back', 'on the branch GitHub names', {}, 0],
    ['holds back', 'a person made on a branch of their own', { head: 'take-it-out', title: 'revert(cli): take it out' }, 0],
    ['does not hold back', 'from a fork', { fork: 'someone/r' }, 1],
    ['does not hold back', 'that brings a change back', { head: 'revert-12-revert-7-something-else', title: 'Reapply "feat: something else"' }, 1],
  ])('%s the revert behind an open one %s, past the first page of pull requests', async (_, __, one, count) => {
    const { root, broke } = await broken();
    const others = Array.from({ length: 100 }, (___, at) => ({ number: at + 100, head: `change-${at}`, state: 'open' as const }));
    const revert = { number: 12, head: 'revert-7-something-else', state: 'open' as const, ...one };

    expect((await reverted({ root, culprit: named(broke), pulls: [...others, revert] })).opened).toHaveLength(count);
  }, 30_000);

  it('says a merge is already reverted when one of its reverts was closed and another was merged', async () => {
    const { root, broke } = await broken();
    const head = revertOf(root, broke);

    const { opened, summary } = await reverted({
      root,
      culprit: named(broke),
      pulls: [{ number: 13, head, state: 'closed' }, { number: 12, head, state: 'closed', merged_at: '2026-12-26T10:00:00Z' }],
    });

    expect(opened).toEqual([]);
    expect(summary).toContain(`https://github.test/o/r/pull/12 already reverted ${broke.slice(0, 12)}`);
  }, 30_000);

  it('says which revert is open already, and what is left to judge', async () => {
    const { root, broke } = await broken();

    const { opened, summary } = await reverted({ root, culprit: named(broke), pulls: [{ number: 12, head: revertOf(root, broke), state: 'open' }] });

    expect(opened).toEqual([]);
    expect(summary).toContain(`https://github.test/o/r/pull/12 already reverts ${broke.slice(0, 12)}. Left to judge: whether to merge this revert, which takes the change out of \`main\`, or close it, which keeps the change. A closed revert is not opened again.`);
  }, 30_000);

  it('says what is left to judge when the search could not decide', async () => {
    const { root } = await broken();
    const out = JSON.stringify({ verdicts: [{ kind: 'undecided', text: 'undecided: test/a\n' }], ran: 'Ran 1 test file.' });

    const { status, opened, summary } = await reverted({ root, culprit: { out, code: 1 } });

    expect({ status, opened }).toEqual({ status: 0, opened: [] });
    expect(summary).toContain('`variance culprit` could not decide every failure. Left to judge: what broke the ones it lists as undecided.');
  }, 30_000);

  it('names the conflict when GitHub cannot make the revert, and opens nothing', async () => {
    const { root, broke } = await broken();

    const { status, opened, summary } = await reverted({ root, culprit: named(broke), refuses: { [broke]: 'Merge conflict' } });

    expect({ status, opened }).toEqual({ status: 0, opened: [] });
    expect(summary).toContain(`The revert of ${broke.slice(0, 12)} conflicts with later work. GitHub said: Merge conflict. No revert was opened. Left to judge: whether to take ${broke.slice(0, 12)} out by hand, or fix \`main\` another way.`);
  }, 30_000);

  it('opens no revert of a commit no pull request merged into the branch, and says what is left to judge', async () => {
    const { root, broke } = await broken();

    const { opened, summary } = await reverted({ root, culprit: named(broke), direct: broke });

    expect(opened).toEqual([]);
    expect(summary).toContain(`No pull request merged ${broke.slice(0, 12)} into \`main\`, so GitHub has nothing to revert. No revert was opened. Left to judge: whether to revert the commit itself.`);
  }, 30_000);

  it.each([
    'Revert "feat: add it" (#13)',
    'revert: take the cache out',
    'revert(cli)!: take the cache out',
  ])('opens no revert of a pull request that is itself a revert, by its title, and says what is left to judge: %s', async (title) => {
    const { root, broke } = await broken(title);

    const { opened, summary } = await reverted({ root, culprit: named(broke) });

    expect(opened).toEqual([]);
    expect(summary).toContain(`${broke.slice(0, 12)} is itself a revert, and undoing it brings back what it took out. No revert was opened. Left to judge: whether to bring that back, or fix \`main\` another way.`);
  }, 30_000);

  it('opens no revert of a revert whose title was edited, by the branch GitHub named', async () => {
    const { root, broke } = await broken('fix: main is red (#13)');

    const { opened, summary } = await reverted({ root, culprit: named(broke), branches: { [broke]: 'revert-12-add-it' } });

    expect(opened).toEqual([]);
    expect(summary).toContain(`${broke.slice(0, 12)} is itself a revert`);
  }, 30_000);

  it.each([
    ['brings a change back', 'Reapply "feat: add it" (#14)'],
    ['reverts a revert', 'Revert "Revert "feat: add it""'],
  ])('reverts a pull request that %s', async (_, title) => {
    const { root, broke } = await broken(title);

    expect((await reverted({ root, culprit: named(broke) })).opened).toHaveLength(1);
  }, 30_000);

  it.each([
    ['whole', {}],
    ['one commit deep', { shallow: true as const }],
  ])('opens no revert of a merge released during the search, names the release and says what is left to judge, in a checkout %s', async (_, checkout) => {
    const { root, broke } = await broken();
    await writeFile(join(root, 'other.txt'), '1\n');
    git(root, ['add', '-A']);
    git(root, ['commit', '--quiet', '-m', 'three']);

    const { opened, summary } = await reverted({ root, culprit: named(broke), meanwhile: { tagged: broke }, ...checkout });

    expect(opened).toEqual([]);
    expect(summary).toContain(`${broke.slice(0, 12)} is in v1.0.0, so a revert on \`main\` does not undo it for whoever has that release. No revert was opened. Left to judge: whether to revert it on \`main\` all the same, or fix \`main\` another way.`);
  }, 30_000);

  it.each([
    ["the workflow's own token", {}, true],
    ["an app's token", { 'github-token': 'app' }, false],
  ])('says whether the checks wait for approval, opened with %s', async (_, inputs, waits) => {
    const { root, broke } = await broken();

    const { opened: [pull], summary } = await reverted({ root, culprit: named(broke), inputs });

    expect([pull!.body, summary].map((text) => text.includes('write access approves them'))).toEqual([waits, waits]);
  }, 30_000);

  it('fails with what GitHub said and the permissions it needs when GitHub refuses the pull request', async () => {
    const { root, broke } = await broken();
    const refusal = 'GitHub Actions is not permitted to create or approve pull requests';

    const { status, opened, printed } = await reverted({ root, culprit: named(broke), refuses: { [broke]: refusal } });

    expect({ status, opened }).toEqual({ status: 2, opened: [] });
    expect(printed).toContain(refusal);
    expect(printed).toContain('Allow GitHub Actions to create and approve pull requests');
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
