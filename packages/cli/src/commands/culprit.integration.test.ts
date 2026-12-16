import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXIT_CLEAN, EXIT_REVIEW } from '../exit.js';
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
const note = (n: number) => ({ [`notes/${n}.md`]: String(n) });
const failed = { file: TOTAL, name: 'adds', ended: 'failed', entered: ['src/total.mjs'] };
const passed = { file: OTHER, name: 'stands', ended: 'passed' };
/** Passes or fails by how many times it ran, counted as files of a folder. */
const counted = (dir: string, fails: string) =>
  `import { readdirSync, writeFileSync } from 'node:fs';\nconst run = readdirSync(${JSON.stringify(dir)}).length;\nwriteFileSync(${JSON.stringify(dir)} + '/' + run, '');\nif (${fails}) process.exit(1);\n`;

describe('variance culprit', () => {
  it('names the merge that broke a test, running only the failing file', async () => {
    const made = await history(FILES, [note(1), note(2), { 'src/total.mjs': sum('a - b') }, note(4), note(5), note(6)]);
    const { code, out, ran } = await ask(made, [failed, passed]);

    expect(out).toContain(`commit: ${made.commits[3]!.slice(0, 12)} change 3\n`);
    expect(out).toContain(`${TOTAL} fails with it (3 of 3 runs) and passes without it, at ${made.commits[2]!.slice(0, 12)} (3 of 3 runs)`);
    expect(out).toContain('failed: adds');
    expect(out).toContain(`Ran 1 test file, ${ran.length} runs at `);
    expect(out).not.toContain('escape');
    expect(new Set(ran)).toEqual(new Set([TOTAL]));
    expect(code).toBe(EXIT_CLEAN);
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
    const { code, out } = await ask(made, [failed]);

    expect(out).toContain(`environment: ${TOTAL} fails at ${made.commits[0]!.slice(0, 12)} too (3 of 3 runs), the tree run 3 passed on`);
    expect(code).toBe(EXIT_CLEAN);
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

  it('refuses a run whose records name no failed test', async () => {
    const made = await history(FILES, [note(1)]);

    await expect(ask(made, [passed])).rejects.toThrow('run 9 failed, and no test failed in its records named `variance-shard-*`');
  });
});
