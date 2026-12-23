import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { landRun } from '@variance-authority/sense/landing';
import { repositoryLayers, testCoverageFile } from '@variance-authority/sense/record-location';
import { indexOutput } from './index-command.js';
import { landJourneys } from './land.js';
import { selectOutput } from './select-command.js';
import { recordOfRun } from './select-evidence.fixture.js';
import { diffSince, diffToTree } from './since.js';

// Spied, not replaced: one case edits the tree after select's first diff of it, and every diff stays git's.
vi.mock('./since.js', async (original) => {
  const actual = await original<typeof import('./since.js')>();
  return { ...actual, diffSince: vi.fn(actual.diffSince), diffToTree: vi.fn(actual.diffToTree) };
});

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-regions-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  vi.mocked(diffSince).mockReset();
  vi.mocked(diffToTree).mockReset();
});

/**
 * A test a partial run left out is charged what changed from the text it last
 * ran to the tree, region by region. Regions are recorded through `landRun`
 * and read through `variance select`.
 */
describe('what changed after a test last ran is read region by region', () => {
  it('skips a test for an edit, committed after it ran, to a function only another test runs', async () => {
    // Both tests load `shared.ts`; `far` runs `forFar`, `near` runs `forNear`.
    // C edits `forNear` and runs `near` alone, a commit follows, and the tree edits it again.
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2') }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near']), repo.root);
    const C = repo.commit({ 'src/shared.ts': shared('n + 1', 'n * 3') }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    repo.commit({ 'src/shared.ts': shared('n + 1', 'n * 4') }, 'D');
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 1', 'n * 5'));

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\n');
    expect(said.err).toContain(`1 test file last ran at ${P.slice(0, 12)}, before the journal's commit ${C.slice(0, 12)}, so it is charged what changed from ${P.slice(0, 12)} to the tree, read in the journal's lines`);
  });

  it('runs a test for an edit, committed after it ran, to a function it ran in a file the run did not load', async () => {
    // `far` alone loads `shared.ts`, so the run at C re-cuts its rows onto C's
    // text and carries the crossing on `forFar` there.
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2'), 'src/near.ts': NEAR }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], { near: 'src/near.ts' }), repo.root);
    repo.commit({ 'src/shared.ts': shared('n + 2', 'n * 2') }, 'C');
    await landRun(repo.file, run(repo.root, repo.git('rev-parse', 'HEAD'), ['near'], { near: 'src/near.ts' }), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
  });

  it('skips a test for an edit, committed after it ran, to a function nobody ran in a file the run did not load', async () => {
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2'), 'src/near.ts': NEAR }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], { near: 'src/near.ts' }), repo.root);
    repo.commit({ 'src/shared.ts': shared('n + 1', 'n * 3') }, 'C');
    await landRun(repo.file, run(repo.root, repo.git('rev-parse', 'HEAD'), ['near'], { near: 'src/near.ts' }), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
  });

  it('skips a test for a comment the tree writes in a function it ran, in a file the run after it did not move', async () => {
    // `far` stands at P, and `shared.ts` is the same at P and at C, where `near` alone ran.
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'test/near.test.ts': "import '../src/near.js';\n", 'src/shared.ts': shared('n + 1', 'n * 2'), 'src/near.ts': NEAR }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], { near: 'src/near.ts' }), repo.root);
    repo.commit({ 'src/near.ts': 'export const near = 2;\n' }, 'C');
    await landRun(repo.file, run(repo.root, repo.git('rev-parse', 'HEAD'), ['near'], { near: 'src/near.ts' }), repo.root);
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('/* a comment */ n + 1', 'n * 2'));

    const said = await repo.select();

    expect(said.err).toContain(`1 test file last ran at ${P.slice(0, 12)}`);
    expect(said.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
  });

  it('runs a test for an edit to a function it ran, when the tree changes while select reads it', async () => {
    // `far` runs `forFar` and last ran at P; C runs `near` alone. The comments
    // above `forFar` go while select reads: either tree alone runs `far`, and
    // only two trees read as one could skip it.
    const nearFirst = (far: string): string => `export function forNear(n) {\n  return n * 2;\n}\n\nexport function forFar(n) {\n  return ${far};\n}\n`;
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'src/shared.ts': nearFirst('n + 1') }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near']), repo.root);
    const C = repo.commit({ 'notes.txt': 'unrelated\n' }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    writeFileSync(join(repo.root, 'src/shared.ts'), `// a\n// b\n// c\n// d\n${nearFirst('n + 9')}`);
    const actual = await vi.importActual<typeof import('./since.js')>('./since.js');
    const settle = (): void => writeFileSync(join(repo.root, 'src/shared.ts'), nearFirst('n + 9'));
    vi.mocked(diffSince).mockImplementation(async (ref, roots, from, options) => {
      const read = await actual.diffSince(ref, roots, from, options);
      if (from === C) settle();
      return read;
    });
    vi.mocked(diffToTree).mockImplementation(async (from, tree, options) => {
      const read = await actual.diffToTree(from, tree, options);
      if (from === C) settle();
      return read;
    });

    const said = await repo.select();

    expect(said.err).toContain(`1 test file last ran at ${P.slice(0, 12)}, before the journal's commit ${C.slice(0, 12)}`);
    expect(said.out).toBe('');
  });

  it('runs a test whose file the tree changes in mode alone since it ran', async () => {
    // `far` stands at P; C edits `forNear` and runs `near` alone. The tree puts
    // P's text back and makes the file executable: from P only the mode moved,
    // which no line of it says, so `far` is charged the whole file.
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2') }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near']), repo.root);
    const C = repo.commit({ 'src/shared.ts': shared('n + 1', 'n * 3') }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 1', 'n * 2'));
    chmodSync(join(repo.root, 'src/shared.ts'), 0o755);
    expect(repo.git('diff', P, '--', 'src/shared.ts')).toContain('new mode 100755');

    const said = await repo.select();

    expect(said.out).toBe('');
  });

  // The run at C lands over a tree holding `held` in `shared.ts`, which it did
  // not load, so the landing keeps that text for `far`'s carried rows, which
  // were never re-cut. The tree is then put back to C, which `far` never ran.
  it.each([
    ['the text it ran', shared('n + 1', 'n * 2')],
    ['a text that differs from it only in a function nobody ran', shared('n + 1', 'n * 9')],
  ])('runs a test whose file the run after it landed over %s, with the tree back at the commit', async (_, held) => {
    const repo = checkout();
    const S = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2'), 'src/near.ts': NEAR }, 'S');
    await landRun(repo.file, run(repo.root, S, ['far', 'near'], { near: 'src/near.ts' }), repo.root);
    const C = repo.commit({ 'src/shared.ts': shared('n + 2', 'n * 2') }, 'C');
    writeFileSync(join(repo.root, 'src/shared.ts'), held);
    await landRun(repo.file, run(repo.root, C, ['near'], { near: 'src/near.ts' }), repo.root);
    repo.git('checkout', '--', 'src/shared.ts');

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
  });

  // `far` runs over an edit of `forFar` that is not committed. The edit is
  // committed as `committed`, `near` alone runs there, and the tree then holds `tree`.
  it.each([
    ['runs a test whose edit, committed after it ran over it, is taken back', 'n + 2', 'n + 1', 'test/near.test.ts\n'],
    ['skips a test whose edit was committed as it ran over it', 'n + 2', 'n + 2', 'test/far.test.ts\ntest/near.test.ts\n'],
    ['runs a test whose edit changed again before it was committed', 'n + 3', 'n + 3', 'test/near.test.ts\n'],
  ])('%s', async (_, committed, tree, skipped) => {
    const { repo } = await ranOverAnEdit(committed);
    writeFileSync(join(repo.root, 'src/shared.ts'), shared(tree, 'n * 2'));

    const said = await repo.select();

    expect(said.out).toBe(skipped);
  });

  it('skips a test whose own text is back in the tree without being committed', async () => {
    const { repo } = await ranOverAnEdit('n + 2', undefined, 'n * 3');
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 2', 'n * 2'));

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\n');
  });

  it.each([
    ['skips a test whose edit is still uncommitted after a run at a later commit', 'n + 2', false, 'test/far.test.ts\ntest/near.test.ts\n'],
    ['skips a test whose edit is committed after a run at a later commit', 'n + 2', true, 'test/far.test.ts\ntest/near.test.ts\n'],
    ['runs a test whose edit is taken back after a run at a later commit without it', 'n + 1', false, 'test/near.test.ts\n'],
  ])('%s', async (_, tree, committed, skipped) => {
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2'), 'src/near.ts': NEAR }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], { near: 'src/near.ts' }), repo.root);
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 2', 'n * 2'));
    await landRun(repo.file, run(repo.root, P, ['far']), repo.root);
    repo.git('commit', '--quiet', '--allow-empty', '-m', 'C');
    await landRun(repo.file, run(repo.root, repo.git('rev-parse', 'HEAD'), ['near'], { near: 'src/near.ts' }), repo.root);
    writeFileSync(join(repo.root, 'src/shared.ts'), shared(tree, 'n * 2'));
    if (committed) repo.commit({}, 'D');

    const said = await repo.select();

    expect(said.out).toBe(skipped);
  });

  it('charges a test whose run named no texts what changed from its commit', async () => {
    const { repo, P } = await ranOverAnEdit('n + 2', forgetTexts);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain(`charged what changed from ${P.slice(0, 12)} to the tree`);
    expect(said.err).toContain('The runs record does not say which uncommitted edits it ran over, so one taken back since is not seen: test/far.test.ts');
  });

  it('runs a test whose shard ran over an edit the other shard did not, once the edit is committed, another run lands and the edit is taken back', async () => {
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2'), 'src/near.ts': NEAR }, 'P');
    const shards = ['near', 'far'].map((name) => join(dirname(repo.file), 'shards', `${name}.bin`));
    await landRun(shards[0]!, run(repo.root, P, ['near'], { near: 'src/near.ts' }), repo.root);
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 2', 'n * 2'));
    await landRun(shards[1]!, run(repo.root, P, ['far']), repo.root);
    await landJourneys(repo.root, shards, repo.file);
    const C = repo.commit({}, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 1', 'n * 2'));

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain(`last ran at ${P.slice(0, 12)} over 1 uncommitted text not known here, so the file is read as changed whole: src/shared.ts`);
  });

  it.each([
    ['skips a test that ran over an edit to a function it never ran, whose text is kept', false],
    ['runs that test and names the file, when the text it ran over is not kept', true],
  ])('%s', async (_, forgotten) => {
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2') }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near']), repo.root);
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 1', 'n * 3'));
    await landRun(repo.file, run(repo.root, P, ['far']), repo.root);
    const C = repo.commit({ 'src/shared.ts': shared('n + 1', 'n * 4') }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
    if (forgotten) rmSync(join(repositoryLayers(repo.root).top, '.texts'), { recursive: true });

    const said = await repo.select();

    expect(said.out).toBe(forgotten ? 'test/near.test.ts\n' : 'test/far.test.ts\ntest/near.test.ts\n');
    const note = `last ran at ${P.slice(0, 12)} over 1 uncommitted text not known here, so the file is read as changed whole: src/shared.ts`;
    expect(said.err.includes(note)).toBe(forgotten);
  });

  it('runs a test that ran with its own file edited, once the edit is committed, another run lands and the edit is taken back', async () => {
    const repo = checkout();
    const P = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2') }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], {}, true), repo.root);
    writeFileSync(join(repo.root, 'test/far.test.ts'), "import '../src/shared.js';\n// an assertion dropped\n");
    await landRun(repo.file, run(repo.root, P, ['far'], {}, true), repo.root);
    repo.git('checkout', '--', 'test/far.test.ts');
    const C = repo.commit({ 'notes.txt': 'unrelated\n' }, 'C');
    await landRun(repo.file, run(repo.root, C, ['near']), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
  });
});

describe('an edit undone while the record still stands at the commit it ran at', () => {
  const PRICED = { ...TESTS, 'test/far.test.ts': "import '../src/shared.js';\nimport '../src/rate.json';\n", 'src/rate.json': '{ "rate": 1 }\n', 'src/shared.ts': shared('n + 1', 'n * 2') };

  it('runs a test that ran with its own file edited', async () => {
    const { repo } = await ranOver('test/far.test.ts', "import '../src/shared.js';\n// an assertion dropped\n");
    repo.git('checkout', '--', 'test/far.test.ts');

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('runs a test that ran over an edit to the JSON it imports', async () => {
    const { repo } = await ranOver('src/rate.json', '{ "rate": 2 }\n');
    repo.git('checkout', '--', 'src/rate.json');

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('runs that test once another run lands at a later commit', async () => {
    const { repo } = await ranOver('src/rate.json', '{ "rate": 2 }\n');
    repo.git('checkout', '--', 'src/rate.json');
    await landRun(repo.file, run(repo.root, repo.commit({ 'notes.txt': 'unrelated\n' }, 'C'), ['near'], {}, true), repo.root);

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('runs a test when the JSON it imports is edited after it ran', async () => {
    const { repo } = await ranOver();
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 2 }\n');

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('skips every test when the edit was made and undone after the run', async () => {
    const { repo } = await ranOver();
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 2 }\n');
    repo.git('checkout', '--', 'src/rate.json');

    expect((await repo.select()).out).toBe('test/far.test.ts\ntest/near.test.ts\n');
  });

  it('says the test ran over a text the tree no longer holds', async () => {
    const { repo } = await ranOver('src/rate.json', '{ "rate": 2 }\n');
    repo.git('checkout', '--', 'src/rate.json');

    expect((await repo.select()).err).toContain('1 test file last ran over a text the tree no longer holds, so it is charged what changed from the text it ran over: src/rate.json');
  });

  it('runs a test whose function is back at the commit while another in its file is edited', async () => {
    const { repo } = await ranOver('src/shared.ts', shared('n + 2', 'n * 2'));
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 1', 'n * 3'));

    expect((await repo.select()).out).toBe('');
  });

  it('runs that test when the text it ran over is not kept', async () => {
    const { repo } = await ranOver('src/shared.ts', shared('n + 2', 'n * 2'));
    rmSync(join(repositoryLayers(repo.root).top, '.texts'), { recursive: true });
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 1', 'n * 3'));

    expect((await repo.select()).out).toBe('');
  });

  it('names no file that was new when a test ran and is gone since, when nothing read it', async () => {
    const { repo } = await ranOver('src/new.json', '{}\n');
    rmSync(join(repo.root, 'src/new.json'));

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
    expect(said.err).not.toContain('src/new.json');
  });

  it('says it does not know which edits a test ran over, on a record that does not name them', async () => {
    const { repo } = await ranOver('src/rate.json', '{ "rate": 2 }\n');
    forgetTexts(repo.file);
    repo.git('checkout', '--', 'src/rate.json');

    expect((await repo.select()).err).toContain("the runs record does not say which uncommitted edits 2 test files ran over at the journal's commit");
  });

  /** `far` and `near` ran at P, then `far` again with `file`, when one is named, holding `text`. */
  async function ranOver(file?: string, text = '') {
    const repo = checkout();
    const P = repo.commit(PRICED, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], {}, true), repo.root);
    if (file !== undefined) writeFileSync(join(repo.root, file), text);
    await landRun(repo.file, run(repo.root, P, ['far'], {}, true), repo.root);
    return { repo, P };
  }
});

/** `far` ran at P over `forFar` edited to `n + 2`, then `near` alone at the commit that holds `committed` and `near`. */
async function ranOverAnEdit(committed: string, between: (file: string) => void = () => undefined, near = 'n * 2') {
  const repo = checkout();
  const P = repo.commit({ ...TESTS, 'src/shared.ts': shared('n + 1', 'n * 2') }, 'P');
  await landRun(repo.file, run(repo.root, P, ['far', 'near']), repo.root);
  writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 2', 'n * 2'));
  await landRun(repo.file, run(repo.root, P, ['far']), repo.root);
  between(repo.file);
  const C = repo.commit({ 'src/shared.ts': shared(committed, near) }, 'C');
  await landRun(repo.file, run(repo.root, C, ['near']), repo.root);
  return { repo, P, C };
}

/** The runs record as it was written before a landing named the texts it ran over. */
function forgetTexts(file: string): void {
  const runs = join(dirname(file), 'coverage.runs.json');
  const held = readFileSync(runs, 'utf8');
  expect(held).toContain('"dirtyTexts"');
  writeFileSync(runs, JSON.stringify(JSON.parse(held, (key, value: unknown) => (key === 'dirtyTexts' ? undefined : value))));
}

const TESTS = {
  'test/far.test.ts': "import '../src/shared.js';\n",
  'test/near.test.ts': "import '../src/shared.js';\n",
};

const NEAR = 'export const near = 1;\n';

/** Two functions, `forFar` and `forNear`, returning the expressions given. */
function shared(far: string, near: string): string {
  return `export function forFar(n) {\n  return ${far};\n}\n\nexport function forNear(n) {\n  return ${near};\n}\n`;
}

/** A repository with its journal, committing whatever is written into it. */
function checkout(root = mkdtempSync(join(tmpdir(), 'va-select-regions-'))) {
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '--quiet', '--initial-branch', 'main');
  git('config', 'user.email', 'fixture@example.test');
  git('config', 'user.name', 'Fixture');
  return {
    root,
    git,
    file: testCoverageFile(root),
    commit(files: Readonly<Record<string, string>>, message: string): string {
      for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), text);
      }
      git('add', '-A');
      git('commit', '--quiet', '-m', message);
      return git('rev-parse', 'HEAD');
    },
    async select() {
      process.chdir(root);
      await indexOutput({ cwd: root });
      return await selectOutput({ cwd: root, format: 'plain' });
    },
  };
}

/**
 * What a run of `names` records. A test enters the function named for it: `far` enters `forFar`.
 * `loads` names the module a test loads instead of `src/shared.ts`,
 * and with `own` a test declares its own file, as a runner does.
 */
function run(root: string, commit: string, names: readonly string[], loads: Readonly<Record<string, string>> = {}, own = false) {
  const itself = (file: string) => [{ name: file, digest: digestString(readFileSync(join(root, file), 'utf8')) }];
  return recordOfRun(root, commit, names.map((name) => ({
    test: { file: `test/${name}.test.ts`, complete: true, startedPrograms: [], preconditions: own ? itself(`test/${name}.test.ts`) : [] },
    entered: { [loads[name] ?? 'src/shared.ts']: [`for${name[0]!.toUpperCase()}${name.slice(1)}`] },
  })));
}
