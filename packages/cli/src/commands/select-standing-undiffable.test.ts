import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { landRun } from '@variance-authority/sense/landing';
import { checkout, NAMES, run, sources } from './select-standing.fixture.js';
import { diffToTree } from './since.js';

// The fixtures have no mainline, which a CI run refuses to do without.
vi.mock('ci-info', () => ({ isCI: false }));

// Spied, not replaced: one case fails the diff from where a test last ran, and every other diff is git's.
vi.mock('./since.js', async (original) => {
  const actual = await original<typeof import('./since.js')>();
  return { ...actual, diffToTree: vi.fn(actual.diffToTree) };
});

/**
 * A test placed at an earlier commit is charged what changed from there to the
 * tree. When git cannot write that diff — past its buffer on a stand far
 * behind, say — nothing says what changed for the tests that ran there, so
 * the imports answer for each of them, and a note names the commit.
 */
describe('a test whose stand git cannot diff against the tree', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-standing-cache-')));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
    vi.mocked(diffToTree).mockReset();
  });

  it('leaves the tests that last ran at a commit git cannot diff against the tree to the imports, and names it', async () => {
    // `far` last ran at P; the run at C ran `near` alone, so `far` stands at P.
    const repo = checkout();
    const P = repo.commit(sources(1, NAMES), 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'src/near.ts': sources(2, ['near'])['src/near.ts']! }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    const actual = await vi.importActual<typeof import('./since.js')>('./since.js');
    vi.mocked(diffToTree).mockImplementation(async (from, tree, options) => (from === P ? undefined : actual.diffToTree(from, tree, options)));

    const said = await repo.select();

    // `near` ran at C, and nothing moved since; nothing changed that `far` imports.
    expect(said.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
    expect(said.err).toContain(`git could not write the diff from ${P.slice(0, 12)}, where 1 test file last ran, to the tree, so imports chose whether it runs, by what this checkout changed`);
  });

  it('runs a test that last ran at a commit git cannot diff against the tree, where it imports a changed file', async () => {
    const repo = checkout();
    const P = repo.commit(sources(1, NAMES), 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'src/near.ts': sources(2, ['near'])['src/near.ts']! }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    writeFileSync(join(repo.root, 'src/far.ts'), sources(2)['src/far.ts']!);
    const actual = await vi.importActual<typeof import('./since.js')>('./since.js');
    vi.mocked(diffToTree).mockImplementation(async (from, tree, options) => (from === P ? undefined : actual.diffToTree(from, tree, options)));

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('answers a test from its record where only another test last ran at a commit git cannot diff', async () => {
    const repo = checkout();
    // The import is computed, so only the record knows that `near` reaches its module.
    const computed = { 'test/near.test.ts': "const name = 'near';\nawait import(`../src/${name}.js`);\n" };
    const P = repo.commit({ ...sources(1, NAMES), ...computed }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'src/near.ts': sources(2, ['near'])['src/near.ts']! }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    writeFileSync(join(repo.root, 'src/near.ts'), sources(3)['src/near.ts']!);
    const actual = await vi.importActual<typeof import('./since.js')>('./since.js');
    vi.mocked(diffToTree).mockImplementation(async (from, tree, options) => (from === P ? undefined : actual.diffToTree(from, tree, options)));

    expect((await repo.select()).out).toBe('test/far.test.ts\n');
  });

  it('runs a test recorded only in part where git does not hold the commit of the record, and says why', async () => {
    const repo = checkout();
    repo.commit(sources(1, NAMES), 'P');
    const recorded = run(repo.root, 'e'.repeat(40), NAMES);
    const tests = recorded.tests.map((test) => ({ ...test, complete: test.file !== 'test/near.test.ts' }));
    await landRun(repo.file, { ...recorded, tests }, repo.root);

    const said = await repo.select();

    // Nothing changed: `far` is left, and what `near` reaches was never seen whole.
    expect(said.out).toBe('test/far.test.ts\n');
    expect(said.err).toContain('1 test file is recorded only in part, so it runs whatever changed: test/near.test.ts');
  });

  it('answers from the record what changed beside a file git cannot write, and names that file', async () => {
    const repo = checkout();
    const computed = { 'test/near.test.ts': "const name = 'near';\nawait import(`../src/${name}.js`);\n" };
    const P = repo.commit({ ...sources(1, NAMES), ...computed }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    // An untracked folder that is a repository with no commit: `git add -A` refuses it.
    mkdirSync(join(repo.root, 'vendor', 'empty'), { recursive: true });
    execFileSync('git', ['init', '--quiet'], { cwd: join(repo.root, 'vendor', 'empty') });
    writeFileSync(join(repo.root, 'src/near.ts'), sources(2)['src/near.ts']!);

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\n');
    expect(said.err).toContain("git could not read part of the working state, which selects no test file: error: 'vendor/empty/' does not have a commit checked out");
  });

  it.each([
    ['the module the record saw it load', 2, 'export const far = 2;\nglobalThis.far = 2;\n'],
    ['a part of the module no run entered', 1, 'export const far = 1;\nglobalThis.far = 1;\nexport function idle() {\n  return 2;\n}\n'],
  ])('leaves the mainline its own tests beside a test git cannot diff the commit of, which runs by its import of %s', async (_, value, edited) => {
    const repo = checkout();
    const idle = 'export function idle() {\n  return 1;\n}\n';
    const start = sources(1, NAMES);
    const P = repo.commit({ ...start, 'src/far.ts': value === 1 ? start['src/far.ts']! + idle : start['src/far.ts']! }, 'P');
    await landRun(repo.file, run(repo.root, P, NAMES), repo.root);
    const C = repo.commit({ 'src/near.ts': sources(2)['src/near.ts']! }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    // The mainline moved on past the record, and `near` is what its commit reaches.
    const M = repo.commit({ 'src/near.ts': sources(3)['src/near.ts']! }, 'M');
    repo.git('update-ref', 'refs/remotes/origin/main', M);
    repo.git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
    repo.git('switch', '--quiet', '-c', 'topic');
    writeFileSync(join(repo.root, 'src/far.ts'), edited);
    const actual = await vi.importActual<typeof import('./since.js')>('./since.js');
    vi.mocked(diffToTree).mockImplementation(async (from, tree, options) => (from === P ? undefined : actual.diffToTree(from, tree, options)));

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain('1 test file is left to the mainline');
    expect(said.err).toContain(`git could not write the diff from ${P.slice(0, 12)}, where 1 test file last ran`);
  });
});
