import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { landCases } from '@variance-authority/sense/landing';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { withCaseSections } from '@variance-authority/sense/cases';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';

/** `variance ask test-composition`, through the command a person types. */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-test-composition-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

describe('variance ask test-composition', () => {
  it('asks for the test file when none is named', async () => {
    await recorded();
    const answered = await run(['ask', 'test-composition']);
    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('--file');
  });

  it('answers a test with its piece and the layer only it enters', async () => {
    await recorded();

    const answered = await run(['ask', 'test-composition', '--file', 'test/order.test.ts', '--name', 'pays']);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n')).toEqual([
      'test/order.test.ts  pays for an order: a footprint of 2 regions.',
      '',
      'Pieces, smaller tests inside it, most shared first:',
      '  test/price.test.ts  prices  (1 of its 1 region inside it)',
      '',
      'Pieces ran 1 of its 2 regions. The other 1 no piece ran:',
      'Its own layer, in modules no piece ran:',
      '  src/order.ts:1-5  function',
      '',
    ]);
  });

  it('groups the tests of a file by the code they ran when no test is named', async () => {
    await recorded();

    const answered = await run(['ask', 'test-composition', '--file', 'test/cart.test.ts']);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n')).toEqual([
      'test/cart.test.ts: 3 tests in 2 groups. The tests of a group ran exactly the same regions.',
      'Inputs and assertions were not compared: a group of several is a candidate for one parameterised test, not a set of duplicates.',
      '',
      'Shared part, run by more than half of the tests (1 region):',
      '  src/cart.ts:1-5  function',
      '',
      '2 tests, 1 region each:',
      '  adds 3',
      '  adds 5',
      'runs the shared part and nothing else',
      '',
      '1 test, 2 regions:',
      '  clears',
      'beyond the shared part (1 region):',
      '  src/clear.ts:1-5  function',
      '',
    ]);
  });

  it('answers a folder by file, and a file of one test as that test', async () => {
    await recorded();

    const folder = await run(['ask', 'test-composition', '--file', 'test']);
    const one = await run(['ask', 'test-composition', '--file', 'test/price.test.ts']);

    expect([folder.code, folder.err, one.code, one.err]).toEqual([EXIT_CLEAN, '', EXIT_CLEAN, '']);
    expect(folder.out).toContain('\n  test/cart.test.ts  3 tests, 2 groups, largest 2\n');
    expect(folder.out).toContain('Next: `variance ask test-composition --file test/cart.test.ts`');
    expect(one.out).toMatch(/^test\/price\.test\.ts {2}prices: a footprint of 1 region\./u);
  });

  it('says when the recording holds no test in the file', async () => {
    await recorded();

    const answered = await run(['ask', 'test-composition', '--file', 'test/gone.test.ts']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('The recording holds no test declared in test/gone.test.ts.');
  });

  it('names the tests of the file when the name chooses none', async () => {
    await recorded();

    const answered = await run(['ask', 'test-composition', '--file', 'test/order.test.ts', '--name', 'refunds']);

    expect(answered.code).toBe(EXIT_OPERATOR);
    expect(answered.err).toContain('No recorded test in test/order.test.ts has refunds in its name. Its 1 recorded test:\n  pays for an order');
  });
});

/**
 * A recording of seven tests: `prices` enters `src/price.ts`, `pays for an
 * order` enters it and `src/order.ts`, two more enter neither, and the three of
 * `test/cart.test.ts` enter `src/cart.ts`, one of them `src/clear.ts` as well.
 * Nothing is structure.
 */
async function recorded(): Promise<void> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-test-composition-')));
  execFileSync('git', ['init', '--quiet', '--initial-branch', 'main'], { cwd: root, stdio: 'pipe' });
  process.chdir(root);
  const at = testCoverageFile(root);
  const files = ['test/price.test.ts', 'test/order.test.ts', 'test/idle.test.ts', 'test/cart.test.ts'];
  const tests = [
    { id: 'p', file: files[0] ?? '', name: 'prices' },
    { id: 'o', file: files[1] ?? '', name: 'pays for an order' },
    { id: 'i1', file: files[2] ?? '', name: 'idles' },
    { id: 'i2', file: files[2] ?? '', name: 'idles again' },
    { id: 'c1', file: files[3] ?? '', name: 'adds 3' },
    { id: 'c2', file: files[3] ?? '', name: 'adds 5' },
    { id: 'c3', file: files[3] ?? '', name: 'clears' },
  ];
  const module = (file: string, entered: readonly number[]) => ({
    file,
    sourceDigest: `digest:${file}`,
    instrumented: true,
    blocks: [{ ordinal: 0, kind: 'function', digest: `block:${file}`, name: '', path: 'entry', source: true, startLine: 1, endLine: 5, testFiles: [...new Set(entered.map((test) => tests[test]?.file ?? ''))] }],
  });
  await writeTestCoverage(at, {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: files.map((file) => ({ file, complete: true, preconditions: [] })),
    modules: [module('src/price.ts', [0, 1]), module('src/order.ts', [1]), module('src/cart.ts', [4, 5, 6]), module('src/clear.ts', [6])],
  });
  const block = (entered: readonly number[]) => ({
    kind: 'function', name: '', path: 'entry', startLine: 1, endLine: 5, source: true, crossings: entered.map((test) => ({ test, distance: 0 })),
  });
  const shard = join(mkdtempSync(join(tmpdir(), 'va-test-composition-shard-')), 'run.bin');
  writeFileSync(shard, withCaseSections(readFileSync(at), { index: encodeExecutionIndex({
    tests,
    modules: [{ file: 'src/price.ts', blocks: [block([0, 1])] }, { file: 'src/order.ts', blocks: [block([1])] }, { file: 'src/cart.ts', blocks: [block([4, 5, 6])] }, { file: 'src/clear.ts', blocks: [block([6])] }],
  }) }));
  const { sections } = await landCases(at, {}, root, { path: shard, coverage: { tests: files.map((file) => ({ file, complete: true })) } });
  writeFileSync(at, withCaseSections(readFileSync(at), sections));
}
