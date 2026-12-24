import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { landRun } from '@variance-authority/sense/landing';
import { repositoryLayers } from '@variance-authority/sense/record-location';
import { indexOutput } from './index-command.js';
import { selectOutput, selectSuite } from './select-command.js';
import { forgetTexts, renameTexts, run, shared, TESTS } from './select-regions.fixture.js';
import { checkout } from './select-standing.fixture.js';

// Cut so a test can refuse the update as a full disk would.
const update = vi.hoisted(() => ({ fails: false }));
vi.mock('@variance-authority/sense/published', async (importOriginal) => {
  const original = await importOriginal<typeof import('@variance-authority/sense/published')>();
  const updateSourceIndex: typeof original.updateSourceIndex = (...args) =>
    update.fails ? Promise.reject(new Error('ENOSPC: no space left on device, write')) : original.updateSourceIndex(...args);
  return { ...original, updateSourceIndex };
});

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-undone-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  update.fails = false;
  vi.unstubAllEnvs();
});

describe('an edit undone while the record still stands at the commit it ran at', () => {
  const PRICED = { ...TESTS, 'test/far.test.ts': "import '../src/shared.js';\nimport '../src/rate.json';\n", 'src/rate.json': '{ "rate": 1 }\n', 'data/fs.json': '{ "a": 1 }\n', 'src/shared.ts': shared('n + 1', 'n * 2') };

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

    expect((await repo.select()).err).toContain('1 test file last ran while the tree held a text it no longer holds, so it is charged what changed from that text: src/rate.json; no text is kept of src/rate.json, so it is read as changed whole');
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

    expect((await repo.select()).err).toContain("the runs record does not say which uncommitted edits 2 test files ran over, so one taken back since may not be seen: ");
  });

  it('still says so of one test when the record does not place another at all', async () => {
    const { repo } = await ranOver('src/rate.json', '{ "rate": 2 }\n');
    forgetTexts(repo.file);
    const runs = join(dirname(repo.file), 'coverage.runs.json');
    writeFileSync(runs, JSON.stringify(JSON.parse(readFileSync(runs, 'utf8'), (_, value: unknown) =>
      Array.isArray(value) ? value.filter((one) => one !== 'test/near.test.ts') : value)));
    repo.git('checkout', '--', 'src/rate.json');

    expect((await repo.select()).err).toContain('the runs record does not say which uncommitted edits 1 test file ran over, so one taken back since may not be seen: test/far.test.ts.\n');
  });

  it('runs a test that ran over an edit to a source file, and says so', async () => {
    const { repo } = await ranOver('src/shared.ts', shared('n + 2', 'n * 2'));
    repo.git('checkout', '--', 'src/shared.ts');

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).toContain('1 test file last ran while the tree held a text it no longer holds, so it is charged what changed from that text: src/shared.ts.\n');
  });

  it('says nothing about texts when every test ran before the edit', async () => {
    const { repo } = await ranOver();
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 2', 'n * 2'));
    repo.git('checkout', '--', 'src/shared.ts');

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
    expect(said.err).not.toContain('src/shared.ts');
    expect(said.err).not.toContain('uncommitted edits');
  });

  it('runs a test that loaded a new file since removed, and names the file until the test runs again', async () => {
    const { repo, P } = await ranOver();
    writeFileSync(join(repo.root, 'src/extra.ts'), shared('n + 7', 'n * 7'));
    writeFileSync(join(repo.root, 'test/far.test.ts'), "import '../src/extra.js';\n");
    await landRun(repo.file, run(repo.root, P, ['far'], { far: 'src/extra.ts' }, true), repo.root);
    rmSync(join(repo.root, 'src/extra.ts'));
    repo.git('checkout', '--', 'test/far.test.ts');

    const before = await repo.select();
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], {}, true), repo.root);
    const after = await repo.select();

    expect(before.out).toBe('test/near.test.ts\n');
    expect(before.err).toContain('src/extra.ts');
    expect(after.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
    expect(after.err).not.toContain('src/extra.ts');
  });

  it('names no undone edit to a file nothing the record holds reaches', async () => {
    const { repo } = await ranOver('data/fs.json', '{ "a": 2 }\n');
    repo.git('checkout', '--', 'data/fs.json');

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
    expect(said.err).not.toContain('data/fs.json');
    expect(said.err).not.toMatch(/nothing about/u);
  });

  it('still names that edit when the source index could not be brought up to the checkout', async () => {
    const { repo } = await ranOver('data/fs.json', '{ "a": 2 }\n');
    repo.git('checkout', '--', 'data/fs.json');
    await repo.select();
    update.fails = true;

    expect((await selectOutput({ cwd: repo.root, format: 'plain' })).err).toContain('charged what changed from that text: data/fs.json');
  });

  it('skips a test that ran over an undone edit it never entered', async () => {
    const { repo, P } = await ranOver();
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 2', 'n * 2'));
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], {}, true), repo.root);
    repo.git('checkout', '--', 'src/shared.ts');

    const said = await repo.select();

    expect(said.out).toBe('test/near.test.ts\n');
    expect(said.err).not.toContain('did not keep');
  });

  it('skips that test when a second edit it did enter nothing of is still in the tree', async () => {
    const { repo, P } = await ranOver(undefined, '', { 'src/other.ts': shared('n + 1', 'n * 2') });
    writeFileSync(join(repo.root, 'src/other.ts'), shared('n + 2', 'n * 2'));
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 2 }\n');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], { far: 'src/other.ts', near: 'src/other.ts' }, true), repo.root);
    repo.git('checkout', '--', 'src/rate.json');
    writeFileSync(join(repo.root, 'src/other.ts'), shared('n + 3', 'n * 2'));

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it.each(['// a note\n', '\n', 'export type T = 1;\n'])('runs a test over an unmeasured helper put back with %j added', async (added) => {
    const helper = 'export const one = () => 1;\n';
    const { repo } = await ranOver('test/helper.ts', 'export const one = () => 2;\n', {
      'test/helper.ts': helper,
      'test/far.test.ts': "import '../src/shared.js';\nimport { one } from './helper.js';\none();\n",
    });
    writeFileSync(join(repo.root, 'test/helper.ts'), added + helper);

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('runs a test that ran with its own file edited, on a record whose texts an earlier build wrote', async () => {
    const { repo } = await ranOver('test/far.test.ts', "import '../src/shared.js';\n// an assertion dropped\n");
    renameTexts(repo.file);
    repo.git('checkout', '--', 'test/far.test.ts');
    await landRun(repo.file, run(repo.root, repo.commit({ 'notes.txt': 'unrelated\n' }, 'C'), ['near'], {}, true), repo.root);

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it.each(['the commit it ran at', 'a later one'])('says an earlier build\'s record, which names an edited source file, may leave out another edit, at %s', async (where) => {
    const { repo, P } = await ranOver('src/rate.json', '{ "rate": 2 }\n');
    writeFileSync(join(repo.root, 'src/shared.ts'), `${readFileSync(join(repo.root, 'src/shared.ts'), 'utf8')}// a note\n`);
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], {}, true), repo.root);
    renameTexts(repo.file);
    repo.git('checkout', '--', 'src');
    if (where === 'a later one') await landRun(repo.file, run(repo.root, repo.commit({ 'notes.txt': 'unrelated\n' }, 'C'), ['near'], {}, true), repo.root);

    expect((await repo.select()).err).toMatch(/does not say which uncommitted edits .*test\/far\.test\.ts/u);
  });

  it('names a data file that changed for one test, when another ran over an edit of it since undone', async () => {
    const repo = checkout();
    const P = repo.commit(PRICED, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], {}, true), repo.root);
    const C = repo.commit({ 'data/fs.json': '{ "a": 5 }\n' }, 'C');
    writeFileSync(join(repo.root, 'data/fs.json'), '{ "a": 2 }\n');
    await landRun(repo.file, run(repo.root, C, ['near'], {}, true), repo.root);
    repo.git('checkout', '--', 'data/fs.json');

    expect((await repo.select()).err).toMatch(/nothing about 1 changed file/u);
  });

  it.each(['src/new.json', 'data/deep/new.json'])('names no %s that nothing held, once another run lands at a later commit', async (file) => {
    const { repo } = await ranOver(file, '{}\n');
    rmSync(join(repo.root, file));
    await landRun(repo.file, run(repo.root, repo.commit({ 'notes.txt': 'unrelated\n' }, 'C'), ['near'], {}, true), repo.root);

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
    expect(said.err).not.toContain(file);
  });

  it('still cuts a selection to its cases when a report the run wrote is gone', async () => {
    const { repo } = await ranOver('junit.xml', '<r/>\n');
    rmSync(join(repo.root, 'junit.xml'));
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 3', 'n * 2'));
    process.chdir(repo.root);
    await indexOutput({ cwd: repo.root });

    expect(await selectSuite({ root: repo.root, cwd: repo.root, grain: 'case' })).toHaveProperty('cases');
  });

  it('runs the tests that ran over a new file the suite rests on, once it is gone', async () => {
    const { repo } = await ranOver('config/setup.ts', 'export {};\n', { 'variance.config.json': '{ "before": ["config"], "suites": { "unit": { "kind": "unit" } } }\n' });
    rmSync(join(repo.root, 'config/setup.ts'));

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it.each([
    ['the suite ignores', { ignore: ['src/rate.json'] }],
    ['no import is walked to', { relations: false }],
  ])('names no undone edit to a file %s, and skips the test', async (_why, suite) => {
    const { repo } = await ranOver('src/rate.json', '{ "rate": 2 }\n', { 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', ...suite } } }) });
    repo.git('checkout', '--', 'src/rate.json');

    const said = await repo.select();

    expect(said.out).toBe('test/far.test.ts\ntest/near.test.ts\n');
    expect(said.err).not.toContain('is charged what changed');
  });

  it('runs a test that declares a file the suite ignores, once an edit to it is undone', async () => {
    const { repo } = await ranOver('src/rate.json', '{ "rate": 2 }\n', {
      'variance.config.json': '{ "suites": { "unit": { "kind": "unit", "ignore": ["src/*.json"] } } }\n',
      'test/far.test.ts': "/// <depends path=\"../src/rate.json\" />\nimport '../src/shared.js';\n",
    });
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 3 }\n');
    const further = await repo.select();
    repo.git('checkout', '--', 'src/rate.json');

    expect(further.out).toBe('test/near.test.ts\n');
    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('runs a test whose edited function was put back while the test ran again', async () => {
    // The third run read `n + 2`, and git calls the file clean when it lands.
    const { repo, P } = await ranOver('src/shared.ts', shared('n + 2', 'n * 2'));
    const during = run(repo.root, P, ['far'], {}, true);
    repo.git('checkout', '--', 'src/shared.ts');
    await landRun(repo.file, during, repo.root);

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('runs that test when another file edited beside it was put back after the run', async () => {
    const near = { 'test/near.test.ts': "import '../src/shared.js';\nimport '../src/near.json';\n", 'src/near.json': '{ "a": 1 }\n' };
    const { repo, P } = await ranOver('src/shared.ts', shared('n + 2', 'n * 2'), near);
    writeFileSync(join(repo.root, 'src/near.json'), '{ "a": 2 }\n');
    const during = run(repo.root, P, ['far'], {}, true);
    repo.git('checkout', '--', 'src/shared.ts');
    await landRun(repo.file, during, repo.root);
    repo.git('checkout', '--', 'src/near.json');

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('runs a test whose JSON was edited again while it ran, once that edit is committed', async () => {
    // `far` read rate 2. Rate 3 was on disk when its run landed, and is what the commit holds.
    const { repo, P } = await ranOver('src/rate.json', '{ "rate": 2 }\n');
    const during = run(repo.root, P, ['far'], {}, true);
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 3 }\n');
    await landRun(repo.file, during, repo.root);
    await landRun(repo.file, run(repo.root, repo.commit({}, 'C'), ['near'], {}, true), repo.root);

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('runs a test whose edited function was put back, once another test ran over the restored file', async () => {
    const { repo, P } = await ranOver('src/shared.ts', shared('n + 2', 'n * 2'));
    repo.git('checkout', '--', 'src/shared.ts');
    await landRun(repo.file, run(repo.root, P, ['near'], {}, true), repo.root);

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('runs a test that loads by a pattern a new file since removed', async () => {
    const { repo } = await ranOver('src/data/new.json', '{}\n', { 'test/far.test.ts': "import '../src/shared.js';\nimport.meta.glob('../src/data/*.json');\n" });
    rmSync(join(repo.root, 'src/data/new.json'));

    expect((await repo.select()).out).toBe('test/near.test.ts\n');
  });

  it('names the texts once when two tests ran over different edits of one file', async () => {
    const { repo, P } = await ranOver('src/shared.ts', shared('n + 2', 'n * 2'));
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 1', 'n * 3'));
    await landRun(repo.file, run(repo.root, P, ['near'], {}, true), repo.root);
    repo.git('checkout', '--', 'src/shared.ts');

    const said = await repo.select();

    expect(said.out).toBe('');
    expect(said.err.match(/the tree held/gu)).toHaveLength(1);
    expect(said.err).toContain('2 test files last ran while the tree held a text it no longer holds');
  });

  it('names no file whose mode alone changed and was put back', async () => {
    const { repo, P } = await ranOver();
    chmodSync(join(repo.root, 'src/shared.ts'), 0o755);
    await landRun(repo.file, run(repo.root, P, ['far'], {}, true), repo.root);
    chmodSync(join(repo.root, 'src/shared.ts'), 0o644);

    expect((await repo.select()).err).not.toContain('no longer holds');
  });

  /** `far` and `near` ran at P, then `far` again with `file`, when one is named, holding `text`. */
  async function ranOver(file?: string, text = '', more: Readonly<Record<string, string>> = {}) {
    const repo = checkout();
    const P = repo.commit({ ...PRICED, ...more }, 'P');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], {}, true), repo.root);
    if (file !== undefined) {
      mkdirSync(dirname(join(repo.root, file)), { recursive: true });
      writeFileSync(join(repo.root, file), text);
    }
    await landRun(repo.file, run(repo.root, P, ['far'], {}, true), repo.root);
    return { repo, P };
  }
});
