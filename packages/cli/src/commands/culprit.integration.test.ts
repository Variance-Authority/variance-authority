import { readdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN, EXIT_REVIEW } from '../exit.js';
import { openTrees } from './culprit-trees.js';
import { culpritFixture } from './culprit.fixture.js';
import { git } from './review-fixture.js';

const { history, ask, temporary } = culpritFixture();

const TOTAL = 'test/total.mjs';
const OTHER = 'test/other.mjs';
const sum = (text: string) => `export const total = (a, b) => ${text};\n`;
const FILES = {
  'src/total.mjs': sum('a + b'),
  [TOTAL]: "import { total } from '../src/total.mjs';\nif (total(2, 3) !== 5) process.exit(1);\n",
  [OTHER]: '',
};
/** A root config that declares no suites. */
const NO_SUITES = { 'variance.config.json': '{}' };
const note = (n: number) => ({ [`notes/${n}.md`]: String(n) });
const failed = { file: TOTAL, name: 'adds', ended: 'failed', entered: ['src/total.mjs'] };
const passed = { file: OTHER, name: 'stands', ended: 'passed' };
/** Passes or fails by how many times it ran, counted as files of a folder. */
const counted = (dir: string, fails: string) =>
  `import { readdirSync, writeFileSync } from 'node:fs';\nconst run = readdirSync(${JSON.stringify(dir)}).length;\nwriteFileSync(${JSON.stringify(dir)} + '/' + run, '');\nif (${fails}) process.exit(1);\n`;

describe('variance culprit', () => {
  it('names the merge that broke a test, bisecting with the failing file alone', async () => {
    const made = await history(FILES, [note(1), note(2), { 'src/total.mjs': sum('a - b') }, note(4), note(5), note(6)]);
    const { code, out, ran } = await ask(made, [failed, passed]);

    expect(out).toContain(`commit: ${made.commits[3]!.slice(0, 12)} change 3\n`);
    expect(out).toContain(`${TOTAL} fails with it (3 of 3 runs) and passes without it, at ${made.commits[2]!.slice(0, 12)} (3 of 3 runs)`);
    expect(out).toContain('failed: adds');
    // The file that passed runs on the red tree and the named one alone, to show that a test can pass there.
    expect(ran.filter((one) => one === OTHER)).toHaveLength(2);
    expect(out).toContain(`Ran 1 test file, ${ran.length - 2} runs at `);
    expect(out).not.toContain('escape');
    expect(new Set(ran)).toEqual(new Set([TOTAL, OTHER]));
    expect(code).toBe(EXIT_CLEAN);
  });

  it('answers in JSON for a program, with the whole commit of the merge', async () => {
    const made = await history(FILES, [note(1), { 'src/total.mjs': sum('a - b') }, { [OTHER]: 'process.exit(1);\n' }]);
    const { code, out } = await ask(made, [failed, { ...passed, ended: 'failed' }], { format: 'json' });

    expect(JSON.parse(out)).toEqual({
      verdicts: [
        { kind: 'commit', commit: made.commits[2], text: expect.stringMatching(/^commit: [0-9a-f]{12} change 2\n/) },
        { kind: 'commit', commit: made.commits[3], text: expect.stringMatching(/^commit: [0-9a-f]{12} change 3\n/) },
      ],
      ran: expect.stringContaining('Ran 2 test files'),
    });
    expect(code).toBe(EXIT_CLEAN);
  });

  it('names the merge from the shards of a project that declares no suites', async () => {
    const made = await history({ ...FILES, ...NO_SUITES }, [note(1), { 'src/total.mjs': sum('a - b') }, { [OTHER]: 'process.exit(1);\n' }]);
    const { out, err, code } = await ask(made, [failed], { shard: [{ ...passed, ended: 'failed' }] });

    expect(err).toBe('');
    expect(out).toContain(`commit: ${made.commits[2]!.slice(0, 12)} change 2\n`);
    expect(out).toContain(`commit: ${made.commits[3]!.slice(0, 12)} change 3\n`);
    expect(code).toBe(EXIT_CLEAN);
  });

  it.each([['suites', {}], ['no suites', NO_SUITES]])('reads the records the run made, and none a restored cache left beside them, where the red commit declares %s', async (_, config) => {
    const made = await history({ ...FILES, ...config }, [note(1), { 'src/total.mjs': sum('a - b') }]);
    const { out, err, ran } = await ask(made, [failed], { leftover: [{ ...passed, ended: 'failed' }], casesOnly: true });

    expect(err).toBe('run 9: passed over 2 records made at another commit\n');
    expect(out).toContain(`commit: ${made.commits[2]!.slice(0, 12)} change 2\n`);
    expect(ran).not.toContain(OTHER);
  });

  it.each([
    ['suites', 'name no commit', {}, [{ ...passed, ended: 'failed' }]],
    ['suites', 'cannot be read', {}, 'unreadable'],
    ['no suites', 'name no commit', NO_SUITES, [{ ...passed, ended: 'failed' }]],
    ['no suites', 'cannot be read', NO_SUITES, 'unreadable'],
  ] as const)('reads the records the red commit declares %s for, and none beside them that %s', async (_, __, config, undeclared) => {
    const made = await history({ ...FILES, ...config }, [note(1), { 'src/total.mjs': sum('a - b') }]);
    // The checkout may stand on a later commit that declares something else.
    await writeFile(join(made.root, 'variance.config.json'), JSON.stringify({ suites: { retired: { kind: 'unit' } } }));
    const { out, ran } = await ask(made, [failed], { uncommitted: true, undeclared });

    expect(out).toContain(`commit: ${made.commits[2]!.slice(0, 12)} change 2\n`);
    expect(ran).not.toContain(OTHER);
  });

  it('reads a record made where git gave no commit', async () => {
    const made = await history(FILES, [note(1), { 'src/total.mjs': sum('a - b') }]);
    const { out } = await ask(made, [failed], { uncommitted: true });

    expect(out).toContain(`commit: ${made.commits[2]!.slice(0, 12)} change 2\n`);
  });

  it('answers a run that still goes from the records it has', async () => {
    const made = await history(FILES, [note(1), { 'src/total.mjs': sum('a - b') }]);
    const { out } = await ask(made, [failed, passed], { facts: { conclusion: null } });

    expect(out).toContain(`commit: ${made.commits[2]!.slice(0, 12)} change 2\n`);
    expect(out).toMatch(/\. Run 9 still goes: a job that fails after this is not in the answer\.\n$/);
  });

  it.each([
    ['a job that failed', { status: 'completed', conclusion: 'failure', steps: [] }],
    ['a step that failed in a job that still runs', { status: 'in_progress', conclusion: null, steps: [{ conclusion: 'success' }, { conclusion: 'failure' }] }],
  ])('runs the whole command for a run that still goes and has %s, on any page of its jobs', async (_, job) => {
    const made = await history(FILES, [note(1), { 'src/total.mjs': sum('a - b') }]);
    const going = Array.from({ length: 100 }, () => ({ status: 'in_progress', conclusion: null, steps: [{ conclusion: null }] }));
    const { out } = await ask(made, [], { records: undefined, run: [process.execPath, TOTAL], facts: { conclusion: null }, jobs: [...going, job] });

    expect(out).toContain(`commit: ${made.commits[2]!.slice(0, 12)} change 2\n`);
  });

  it('tries the merges the record reached first', async () => {
    const merges = Array.from({ length: 40 }, (_, at) => (at === 4 ? { 'src/total.mjs': sum('a - b') } : note(at)));
    const { ran } = await ask(await history(FILES, merges), [failed]);

    // The red and green trees and the two sides of the merge, three runs each: no other tree is tried.
    expect(ran).toHaveLength(12);
  });

  it('names a merge the record did not reach, with an escape entry', async () => {
    const files = { ...FILES, 'limit.txt': '5', [TOTAL]: "import { readFileSync } from 'node:fs';\nif (readFileSync('limit.txt', 'utf8') !== '5') process.exit(1);\n" };
    const made = await history(files, [note(1), { 'limit.txt': '6' }, { 'src/total.mjs': sum('b + a') }]);
    const { out } = await ask(made, [failed]);

    expect(out).toContain(`commit: ${made.commits[2]!.slice(0, 12)} change 2\n`);
    expect(out).toContain(`escape: ${made.commits[2]!.slice(0, 12)} changed limit.txt, none of which the record says ${TOTAL} read`);
  });

  it('calls a test that passes and fails on one tree a flake, and names no merge', async () => {
    const dir = await temporary();
    const made = await history({ ...FILES, [TOTAL]: counted(dir, 'run === 0') }, [note(1), note(2)]);
    const { code, out, ran } = await ask(made, [failed, passed]);

    expect(out).toContain(`flake: ${TOTAL} passed 1 of 2 runs at ${made.commits[2]!.slice(0, 12)}`);
    expect(out).toContain('failed: adds');
    expect(out).not.toContain('commit:');
    expect(ran).toEqual([TOTAL, TOTAL]);
    expect(code).toBe(EXIT_CLEAN);
  });

  it('calls a test that passes alone and beside the files it ran with a flake', async () => {
    const made = await history(FILES, [note(1)]);
    const { out, ran } = await ask(made, [failed, passed]);

    expect(out).toContain(`flake: ${TOTAL} passed 3 of 3 runs at ${made.commits[1]!.slice(0, 12)}, and beside the 1 file it ran with`);
    expect(ran).toEqual([TOTAL, TOTAL, TOTAL, `${OTHER} ${TOTAL}`]);
  });

  it('calls a test that passes alone and fails beside the files it ran with an order failure', async () => {
    const made = await history({ ...FILES, [OTHER]: 'globalThis.dirty = true;\n', [TOTAL]: 'if (globalThis.dirty) process.exit(1);\n' }, [note(1)]);
    const { code, out } = await ask(made, [failed, passed]);

    expect(out).toContain(`order: ${TOTAL} passes alone (3 of 3 runs) and fails beside the 1 file it ran with (3 of 3 runs), which passes without it`);
    expect(code).toBe(EXIT_CLEAN);
  });

  it('calls a test that fails on the last green tree too an environment failure', async () => {
    const made = await history({ ...FILES, [TOTAL]: 'process.exit(1);\n' }, [note(1), note(2)]);
    const { code, out } = await ask(made, [failed, passed]);

    expect(out).toContain(`environment: ${TOTAL} fails at ${made.commits[0]!.slice(0, 12)} too (3 of 3 runs), the tree run 3 passed on`);
    expect(out).toContain('and 2 runs of files that passed in the run, to see that those trees can run tests');
    expect(code).toBe(EXIT_CLEAN);
  });

  it('gives no verdict on trees where nothing can pass', async () => {
    const needs = "import { existsSync } from 'node:fs';\nif (!existsSync('installed')) process.exit(1);\n";
    const made = await history({ ...FILES, [TOTAL]: needs, [OTHER]: needs }, [note(1)]);
    const { code, out } = await ask(made, [failed, passed]);

    expect(out).toContain(`undecided: ${TOTAL} fails at ${made.commits[1]!.slice(0, 12)} (3 of 3 runs), and so do files that passed there in run 9: --setup does not make the tree ready`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it('does not blame the environment where no file shows that a test can pass', async () => {
    const made = await history({ ...FILES, [TOTAL]: 'process.exit(1);\n' }, [note(1)]);
    const { code, out } = await ask(made, [failed]);

    expect(out).toContain('no file shows that a test can pass there');
    expect(out).not.toContain('environment:');
    expect(code).toBe(EXIT_REVIEW);
  });

  it('names no merge whose tree fails every test, and says which merges are left', async () => {
    const broken = { [OTHER]: 'process.exit(1);\n', [TOTAL]: 'process.exit(1);\n' };
    const made = await history(FILES, [broken, { [OTHER]: '', [TOTAL]: FILES[TOTAL], 'src/total.mjs': sum('a - b') }]);
    const { code, out } = await ask(made, [failed, passed]);

    expect(out).toContain(`undecided: ${TOTAL} started failing in one of 2 merges`);
    expect(out).not.toContain('commit:');
    expect(code).toBe(EXIT_REVIEW);
  });

  it('keeps the merge that broke it among the suspects when no test passes on two trees before it', async () => {
    const down = { [OTHER]: 'process.exit(1);\n', [TOTAL]: 'process.exit(1);\n' };
    const made = await history(FILES, [note(1), note(2), down, note(4), { [OTHER]: '', [TOTAL]: FILES[TOTAL], 'src/total.mjs': sum('a - b') }, note(6)]);
    const { code, out } = await ask(made, [failed, passed]);

    expect(out).toContain(`undecided: ${TOTAL} started failing in one of 3 merges`);
    expect(out).toContain(`${made.commits[5]!.slice(0, 12)} change 5`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it('gives no verdict on a file that passes now and whose record names no failed case', async () => {
    const { code, out } = await ask(await history(FILES, [note(1)]), [{ ...failed, ended: 'passed' }], { crashed: [TOTAL] });

    expect(out).toContain(`undecided: ${TOTAL} passes alone (3 of 3 runs), and the record names no case it failed`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it('gives no verdict where the test wavers on the green tree and fails steadily on the red one', async () => {
    const dir = await temporary();
    const made = await history({ ...FILES, [TOTAL]: counted(dir, 'run % 2 === 0') }, [{ [TOTAL]: 'process.exit(1);\n' }]);
    const { code, out } = await ask(made, [failed]);

    expect(out).toContain(`undecided: ${TOTAL} fails every run at ${made.commits[1]!.slice(0, 12)} and passed 1 of 2 runs at ${made.commits[0]!.slice(0, 12)}`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it('does not blame a merge that only renamed the failing file', async () => {
    const made = await history({ 'a.txt': '', 'test/old.mjs': 'process.exit(1);\n' }, [{ 'test/old.mjs': null, [TOTAL]: 'process.exit(1);\n' }]);
    const { code, out } = await ask(made, [failed]);

    expect(out).toContain(`undecided: ${made.commits[1]!.slice(0, 12)} change 1 renamed test/old.mjs to ${TOTAL}`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it('names the merge that copied a test into one that never passed', async () => {
    const test = (text: string) => `${'// the same line\n'.repeat(20)}${text}`;
    const made = await history({ 'a.txt': '', [OTHER]: test('') }, [{ [OTHER]: test('// edited\n'), [TOTAL]: test('process.exit(1);\n') }]);
    const { code, out } = await ask(made, [failed, passed]);

    expect(out).toContain(`commit: ${made.commits[1]!.slice(0, 12)} change 1\n  ${TOTAL} fails with it (3 of 3 runs) and is not there without it`);
    expect(code).toBe(EXIT_CLEAN);
  });

  it('gives no verdict when the setup fails on a tree it made ready before', async () => {
    const dir = await temporary();
    // The setup fails the second time it runs at one commit, which `at` tells apart.
    const setup = `import { existsSync, readFileSync, writeFileSync } from 'node:fs';\nconst at = ${JSON.stringify(dir)} + '/' + readFileSync('at', 'utf8');\nif (existsSync(at)) process.exit(1);\nwriteFileSync(at, '');\n`;
    const made = await history({ ...FILES, at: '0', 'setup.mjs': setup }, [{ at: '1' }, { at: '2', 'src/total.mjs': sum('a - b') }, { at: '3' }, { at: '4' }]);
    const { code, out } = await ask(made, [failed], { setup: `"${process.execPath}" setup.mjs` });

    expect(out).toContain(`undecided: ${TOTAL} started failing with ${made.commits[2]!.slice(0, 12)} change 2, and --setup failed at ${made.commits[2]!.slice(0, 12)} when it was tried again`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it('gives each merge its own files when two broke different tests, a file that crashed on import included', async () => {
    const made = await history(FILES, [note(1), { [OTHER]: 'process.exit(1);\n' }, note(3), { 'src/total.mjs': sum('a - b') }]);
    const { out } = await ask(made, [failed], { crashed: [OTHER] });

    expect(out).toMatch(new RegExp(`commit: ${made.commits[2]!.slice(0, 12)} change 2\\n  ${OTHER} fails with it`, 'u'));
    expect(out).toMatch(new RegExp(`commit: ${made.commits[4]!.slice(0, 12)} change 4\\n  ${TOTAL} fails with it`, 'u'));
  });

  it('names the merge that added a test which never passed', async () => {
    const made = await history({ 'a.txt': '' }, [note(1), { [TOTAL]: 'process.exit(1);\n' }, note(3)]);
    const { out } = await ask(made, [failed]);

    expect(out).toContain(`commit: ${made.commits[2]!.slice(0, 12)} change 2\n  ${TOTAL} fails with it (3 of 3 runs) and is not there without it`);
  });

  it('runs a command that names no files as it is, and reads no record', async () => {
    const made = await history(FILES, [note(1), { 'src/total.mjs': sum('a - b') }, note(3)]);
    const { out, calls } = await ask(made, [], { records: undefined, run: [process.execPath, TOTAL] });

    expect(out).toContain(`commit: ${made.commits[2]!.slice(0, 12)} change 2\n  the command fails with it (3 of 3 runs)`);
    expect(calls.every(([program]) => program === 'api')).toBe(true);
  });

  it('answers a range when the setup fails on every tree between', async () => {
    const made = await history({ ...FILES, 'setup.mjs': '' }, [{ 'setup.mjs': 'process.exit(1);\n' }, { 'src/total.mjs': sum('a - b') }, { 'setup.mjs': '' }]);
    const { code, out } = await ask(made, [failed], { setup: `"${process.execPath}" setup.mjs` });

    expect(out).toContain(`undecided: ${TOTAL} started failing in one of 3 merges`);
    expect(out).toContain(`${made.commits[2]!.slice(0, 12)} change 2`);
    expect(code).toBe(EXIT_REVIEW);
  });

  it('leaves the checkout as it was, and no worktree behind', async () => {
    const made = await history(FILES, [{ 'src/total.mjs': sum('a - b') }]);
    const before = readdirSync(made.root).sort();
    await ask(made, [failed]);

    expect(git(made.root, ['worktree', 'list']).trim().split('\n')).toHaveLength(1);
    expect(git(made.root, ['status', '--short'])).toBe('');
    expect(readdirSync(made.root).sort()).toEqual(before);
    expect(readdirSync(join(made.root, '.git'))).not.toContain('worktrees');
  });

  it('leaves no worktree behind when a signal ends it', async () => {
    const made = await history(FILES, []);
    const held = process.listeners('SIGTERM');
    const trees = await openTrees(made.root, { run: [process.execPath, 'run.mjs', join(await temporary(), 'runs'), '{files}'], setup: undefined }, () => {});
    await trees.tally(made.commits[0]!, TOTAL, 1);
    expect(git(made.root, ['worktree', 'list']).trim().split('\n')).toHaveLength(2);

    const exit = vi.spyOn(process, 'exit').mockReturnValue(undefined as never);
    try {
      for (const each of process.listeners('SIGTERM').filter((one) => !held.includes(one))) each('SIGTERM');
      expect(exit).toHaveBeenCalledWith(143);
      expect(git(made.root, ['worktree', 'list']).trim().split('\n')).toHaveLength(1);
    } finally {
      exit.mockRestore();
    }
    expect(process.listeners('SIGTERM')).toEqual(held);
  });

  it('refuses a run whose records name no failed test', async () => {
    const made = await history(FILES, [note(1)]);

    await expect(ask(made, [passed])).rejects.toThrow('run 9 failed, and no test failed in its records named `variance-shard-*`');
  });
});
