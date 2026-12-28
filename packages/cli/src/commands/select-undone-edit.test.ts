import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { landRun } from '@variance-authority/sense/landing';
import { indexOutput } from './index-command.js';
import { selectSuite } from './select-command.js';
import { run, shared, TESTS } from './select-regions.fixture.js';
import { checkout } from './select-standing.fixture.js';

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-undone-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

describe('an edit undone while the commits\' record still stands at the commit it ran at', () => {
  const PRICED = { ...TESTS, 'test/far.test.ts': "import '../src/shared.js';\nimport '../src/rate.json';\n", 'src/rate.json': '{ "rate": 1 }\n', 'src/shared.ts': shared('n + 1', 'n * 2') };
  const ONLY_NEAR_SKIPPED = 'test/near.test.ts\n';
  const BOTH_SKIPPED = 'test/far.test.ts\ntest/near.test.ts\n';

  it.each<[string, string, string, Readonly<Record<string, string>>?]>([
    ['its own file', 'test/far.test.ts', "import '../src/shared.js';\n// an assertion dropped\n"],
    ['a function it entered', 'src/shared.ts', shared('n + 2', 'n * 2')],
    ['the JSON it imports', 'src/rate.json', '{ "rate": 2 }\n'],
    ['a file it declares', 'src/rate.json', '{ "rate": 2 }\n', { 'test/far.test.ts': "/// <depends path=\"../src/rate.json\" />\nimport '../src/shared.js';\n" }],
    ['a new file under a pattern it loads', 'src/data/new.json', '{}\n', { 'test/far.test.ts': "import '../src/shared.js';\nimport.meta.glob('../src/data/*.json');\n" }],
    ['a new file the suite rests on', 'config/setup.ts', 'export {};\n', { 'variance.config.json': '{ "before": ["config"], "suites": { "unit": { "kind": "unit" } } }\n' }],
  ])('skips a test that passed over an edit of %s, since it passed at the commit too', async (_what, file, text, more = {}) => {
    const { repo } = await ranOver(file, text, more);
    if (file in { ...PRICED, ...more }) repo.git('checkout', '--', file);
    else rmSync(join(repo.root, file));

    expect((await repo.select()).out).toBe(BOTH_SKIPPED);
  });

  it('skips that test once another run lands at a later commit', async () => {
    const { repo } = await ranOver('src/rate.json', '{ "rate": 2 }\n');
    repo.git('checkout', '--', 'src/rate.json');
    await landRun(repo.file, run(repo.root, repo.commit({ 'notes.txt': 'unrelated\n' }, 'C'), ['near'], {}, true), repo.root);

    expect((await repo.select()).out).toBe(BOTH_SKIPPED);
  });

  it('runs a test when the JSON it imports is edited after it ran', async () => {
    const { repo } = await ranOver();
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 2 }\n');

    expect((await repo.select()).out).toBe(ONLY_NEAR_SKIPPED);
  });

  it('skips every test when the edit was made and undone after the run', async () => {
    const { repo } = await ranOver();
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 2 }\n');
    repo.git('checkout', '--', 'src/rate.json');

    expect((await repo.select()).out).toBe(BOTH_SKIPPED);
  });

  it('skips a test whose function is back at the commit while another in its file is edited', async () => {
    const { repo } = await ranOver('src/shared.ts', shared('n + 2', 'n * 2'));
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 1', 'n * 3'));

    expect((await repo.select()).out).toBe('test/far.test.ts\n');
  });

  it('answers by the pass at the commit when a file is edited again that the test entered only in its run over an edit', async () => {
    const { repo, P } = await ranOver(undefined, '', { 'src/other.ts': shared('n + 1', 'n * 2') });
    writeFileSync(join(repo.root, 'src/other.ts'), shared('n + 2', 'n * 2'));
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 2 }\n');
    await landRun(repo.file, run(repo.root, P, ['far', 'near'], { far: 'src/other.ts', near: 'src/other.ts' }, true), repo.root);
    repo.git('checkout', '--', 'src/rate.json');
    writeFileSync(join(repo.root, 'src/other.ts'), shared('n + 3', 'n * 2'));

    expect((await repo.select()).out).toBe(BOTH_SKIPPED);
  });

  it('still cuts a selection to its cases when a report the run wrote is gone', async () => {
    const { repo } = await ranOver('junit.xml', '<r/>\n');
    rmSync(join(repo.root, 'junit.xml'));
    writeFileSync(join(repo.root, 'src/shared.ts'), shared('n + 3', 'n * 2'));
    process.chdir(repo.root);
    await indexOutput({ cwd: repo.root });

    expect(await selectSuite({ root: repo.root, cwd: repo.root, grain: 'case' })).toHaveProperty('cases');
  });

  it('runs a test that declares a file the suite ignores, once the file is edited again', async () => {
    const { repo } = await ranOver('src/rate.json', '{ "rate": 2 }\n', {
      'variance.config.json': '{ "suites": { "unit": { "kind": "unit", "ignore": ["src/*.json"] } } }\n',
      'test/far.test.ts': "/// <depends path=\"../src/rate.json\" />\nimport '../src/shared.js';\n",
    });
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 3 }\n');

    expect((await repo.select()).out).toBe(ONLY_NEAR_SKIPPED);
  });

  it('keeps the pass at the commit when a run read a function put back before it landed', async () => {
    // The run read `n + 2`, and git calls the file clean when it lands.
    const { repo, P } = await ranOver('src/shared.ts', shared('n + 2', 'n * 2'));
    const during = run(repo.root, P, ['far'], {}, true);
    repo.git('checkout', '--', 'src/shared.ts');
    await landRun(repo.file, during, repo.root);

    expect((await repo.select()).out).toBe(BOTH_SKIPPED);
  });

  it('runs a test whose JSON was edited again while it ran, once that edit is committed', async () => {
    // `far` read rate 2. Rate 3 was on disk when its run landed, and is what the commit holds.
    const { repo, P } = await ranOver('src/rate.json', '{ "rate": 2 }\n');
    const during = run(repo.root, P, ['far'], {}, true);
    writeFileSync(join(repo.root, 'src/rate.json'), '{ "rate": 3 }\n');
    await landRun(repo.file, during, repo.root);
    await landRun(repo.file, run(repo.root, repo.commit({}, 'C'), ['near'], {}, true), repo.root);

    expect((await repo.select()).out).toBe(ONLY_NEAR_SKIPPED);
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
