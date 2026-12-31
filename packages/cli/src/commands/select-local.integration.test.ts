import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordOfCases } from '@variance-authority/sense/cases';
import { landRun } from '@variance-authority/sense/landing';
import { npmLock } from './select-install-fixture.js';
import { recorded } from './select-local.fixture.js';
import { shared } from './select-regions.fixture.js';

const cwd = process.cwd();
const ALL = ['far', 'near', 'pad', 'rate'];

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-local-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

/** A selection over uncommitted edits, answered by TypeScript and by the native executable alone. */
describe('`variance select` after tests ran over uncommitted edits', () => {
  const FAR = { 'src/shared.ts': shared('n + 2', 'n * 2') };
  const BOTH = { 'src/shared.ts': shared('n + 2', 'n * 3') };
  const BACK = { 'src/shared.ts': shared('n + 1', 'n * 2') };

  it('says the only recorded run was over uncommitted files, and runs what imports choose without a record', async () => {
    const repo = await recorded();
    rmSync(repo.file);
    repo.edit(FAR);
    await repo.ran(ALL);
    repo.edit(BOTH);
    const local = repo.file.replace(/\.bin$/u, '.local.bin');
    const [said, runs] = [repo.said(), repo.runs()];
    expect(said).toContain(`every run recorded at ${local} was over uncommitted files, or git could not tell, and a record counts from its first run at a commit, so imports chose:`);
    expect(said).not.toContain('no execution journal');

    rmSync(local);
    expect(repo.said()).toContain(`no execution journal at ${repo.file}, so imports chose:`);
    expect([runs, repo.runs()]).toEqual([['far', 'near'], ['far', 'near']]);
  });

  it('says the same after a runner that lays its checks at the commits\' record, until that record holds cases', async () => {
    const repo = await recorded();
    rmSync(repo.file);
    repo.edit(FAR);
    await landRun(repo.file, repo.run(ALL), repo.root, undefined, Buffer.from('{}'));
    repo.edit(BOTH);
    const said = repo.said();
    expect(said).toContain('was over uncommitted files, or git could not tell, and a record counts from its first run at a commit, so imports chose:');
    expect(said).not.toContain('holds no coverage');
    expect(repo.runs()).toEqual(['far', 'near']);

    writeFileSync(repo.file, recordOfCases({ index: Buffer.from('cases') }));
    expect(repo.said()).toContain(`the record at ${repo.file} holds no coverage, so imports chose:`);
  });

  it('runs the test that entered an edited function, and nothing once that test passed', async () => {
    const repo = await recorded();
    repo.edit(FAR);
    expect(repo.runs()).toEqual(['far']);

    await repo.ran(['far']);
    expect(repo.runs()).toEqual([]);
  });

  it('runs only the tests that entered what a second edit changed', async () => {
    const repo = await recorded();
    repo.edit(FAR);
    await repo.ran(['far']);
    repo.edit(BOTH);

    expect(repo.runs()).toEqual(['near']);
  });

  it('runs nothing once every edit is undone, or committed, when every test passed', async () => {
    const repo = await recorded();
    repo.edit(FAR);
    await repo.ran(['far']);
    repo.edit(BACK);
    expect(repo.runs()).toEqual([]);

    repo.edit(FAR);
    repo.commit({}, 'C');
    expect(repo.runs()).toEqual([]);
  });

  it('runs a test that ran over an edit no longer there, when the function it entered is edited again', async () => {
    const repo = await recorded();
    repo.edit(FAR);
    await repo.ran(['far']);
    repo.edit({ 'src/shared.ts': shared('n + 3', 'n * 2') });

    expect(repo.runs()).toEqual(['far']);
  });

  // A run that fails and one that is interrupted are held alike: neither saw its test file whole.
  it('runs a test that failed or did not finish over an edit, also once the edit is undone or committed', async () => {
    const repo = await recorded();
    repo.edit(FAR);
    await repo.ran(['far'], { complete: false });
    expect(repo.runs()).toEqual(['far']);

    repo.edit(BACK);
    expect(repo.runs()).toEqual(['far']);

    repo.edit({ ...FAR });
    repo.commit({}, 'C');
    expect(repo.runs()).toEqual(['far']);
  });

  it('forgets that failure once the test passes at a commit', async () => {
    const repo = await recorded();
    repo.edit(FAR);
    await repo.ran(['far'], { complete: false });
    repo.edit(BACK);
    await repo.ran(['far']);

    expect(repo.runs()).toEqual([]);
  });

  it('runs a test that passed over an edit when a package it imports is bumped after', async () => {
    const repo = await recorded();
    repo.edit({ 'src/pad.ts': "import 'left-pad';\nexport const pad = 2;\n" });
    await repo.ran(['pad']);
    expect(repo.runs()).toEqual([]);

    repo.edit({ 'package-lock.json': npmLock('1.4.0') });
    expect(repo.runs()).toEqual(['pad']);
  });

  it('runs a test that passed over an edit when it failed at a commit that came later', async () => {
    const repo = await recorded();
    repo.edit(FAR);
    await repo.ran(['far']);
    repo.commit({}, 'C');
    await repo.ran(['far'], { complete: false });

    expect(repo.runs()).toEqual(['far']);
  });

  it('runs every test that passed over an edit when a file the suite declares under `before` changed', async () => {
    const repo = await recorded({ 'setup/all.ts': 'globalThis.a = 1;\n', 'variance.config.json': '{ "before": ["setup"], "suites": { "unit": { "kind": "unit" } } }\n' });
    repo.edit({ 'setup/all.ts': 'globalThis.a = 2;\n' });
    await repo.ran(ALL);

    expect(repo.runs()).toEqual(ALL);
  });

  it('runs a test that passed over an edit to a fixture it declares', async () => {
    const repo = await recorded({ 'data/a.txt': 'a\n', 'test/far.test.ts': "/// <depends path=\"../data/a.txt\" />\nimport '../src/shared.js';\n" });
    repo.edit({ 'data/a.txt': 'b\n' });
    await repo.ran(['far']);

    expect(repo.runs()).toEqual(['far']);
  });

  it('runs a test that passed over a file added under a glob it loads', async () => {
    const repo = await recorded({ 'src/parts/a.json': '1\n', 'test/far.test.ts': "import '../src/shared.js';\nimport.meta.glob('../src/parts/*.json');\n" });
    repo.edit({ 'src/parts/b.json': '2\n' });
    await repo.ran(['far']);

    expect(repo.runs()).toEqual(['far']);
  });

  it('runs the test whose import a new file wins, also one that passed over another edit', async () => {
    const repo = await recorded({ 'src/b/index.ts': 'export const b = 1;\n', 'src/shared.ts': `import { b } from './b';\n${shared('n + b', 'n * b')}`, 'test/rate.test.ts': "import '../src/b/index.js';\n" });
    const entered = (name: 'forFar' | 'forNear') => ({ entered: { 'src/shared.ts': [name], 'src/b/index.ts': [] } });
    await repo.ran(['far'], entered('forFar'));
    await repo.ran(['near'], entered('forNear'));
    repo.edit({ 'src/shared.ts': `import { b } from './b';\n${shared('n + b + 1', 'n * b')}` });
    await repo.ran(['far'], entered('forFar'));
    repo.edit({ 'src/b.ts': 'export const b = 2;\n' });

    expect(repo.runs()).toEqual(['far', 'near']);
  });

  it.each([
    ['moved to a new file', { 'src/moved.ts': 'export function forFar(n) {\n  return n + 1;\n}\n', 'src/shared.ts': "export { forFar } from './moved.js';\n\nexport function forNear(n) {\n  return n * 2;\n}\n" }, ['far']],
    ['under a new `export *`', { 'src/moved.ts': 'export const more = 1;\n', 'src/shared.ts': `export * from './moved.js';\n${shared('n + 1', 'n * 2')}` }, ['far', 'near']],
    ['removed', { 'src/shared.ts': 'export function forNear(n) {\n  return n * 2;\n}\n' }, ['far']],
    ['renamed', { 'src/shared.ts': shared('n + 1', 'n * 2').replace('forFar', 'forFarther') }, ['far']],
    ['under a changed module state', { 'src/shared.ts': `globalThis.seen = 1;\n${shared('n + 1', 'n * 2')}` }, ['far', 'near']],
    ['under a changed import', { 'src/shared.ts': `import './rate.json';\n${shared('n + 1', 'n * 2')}` }, ['far', 'near']],
    ['whose own test changed', { 'test/far.test.ts': "import '../src/shared.js';\nglobalThis.asserted = 1;\n" }, ['far']],
  ])('runs the tests that entered a function %s, after they passed over an earlier edit', async (_, files, expected) => {
    const repo = await recorded();
    repo.edit({ 'src/shared.ts': `${shared('n + 1', 'n * 2')}export function other() {\n  return 1;\n}\n` });
    await repo.ran(['far', 'near']);
    repo.edit(files);

    expect(repo.runs()).toEqual(expected);
  });

  it('runs an added test with a budget of nothing until it passed, and then no more, committed or not', async () => {
    const repo = await recorded();
    repo.edit({ 'test/added.test.ts': "import '../src/shared.js';\n" });
    expect(await repo.budgeted()).toEqual(['added']);

    await repo.ran(['added'], { entered: { 'src/shared.ts': ['forNear'] } });
    expect(await repo.budgeted()).toEqual([]);

    repo.commit({}, 'C');
    expect(repo.runs()).toEqual([]);
  });

  it('runs a test over data edited after its run read it', async () => {
    const repo = await recorded();
    repo.edit({ 'src/rate.json': '{ "rate": 2 }\n' });
    const during = repo.run(['rate']);
    repo.edit({ 'src/rate.json': '{ "rate": 3 }\n' });
    await repo.land(during);

    expect(repo.runs()).toEqual(['rate']);
  });

  it('holds no pass over a function that was put back while the test ran', async () => {
    const repo = await recorded();
    repo.edit(FAR);
    const during = repo.run(['far']);
    repo.edit(BACK);
    await repo.land(during);
    expect(repo.runs()).toEqual([]);

    repo.commit({ 'src/shared.ts': shared('n + 3', 'n * 2') }, 'C');
    expect(repo.runs()).toEqual(['far']);
  });

  it('runs a test whose pass the runs beside the local record say of another write of it', async () => {
    const repo = await recorded();
    const beside = repo.file.replace(/\.bin$/, '.local.runs.json');
    repo.edit(FAR);
    await repo.ran(['far']);
    const first = readFileSync(beside);
    await repo.ran(['far', 'near']);
    expect(repo.runs()).toEqual([]);

    writeFileSync(beside, first);
    expect(repo.runs()).toEqual(['far']);
    rmSync(beside);
    expect(repo.runs()).toEqual(['far']);
  });
});
