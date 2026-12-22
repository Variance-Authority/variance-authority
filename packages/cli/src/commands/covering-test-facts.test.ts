import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import '../bin.fixture.js';
import { main } from '../bin.js';

/**
 * Two packages and three test files: one whose case calls one module of its
 * own package, one whose cases call into both packages, and one whose case
 * entered no function.
 */
const ONE = 'packages/a/src/one.test.ts';
const CROSS = 'packages/a/src/cross.test.ts';
const IDLE = 'packages/a/src/idle.test.ts';
const LOOSE = 'packages/a/src/loose.test.ts';

const INDEX = {
  tests: [
    { id: 'one', file: ONE, name: 'adds' },
    { id: 'cross 1', file: CROSS, name: 'sends' },
    { id: 'cross 2', file: CROSS, name: 'adds' },
    { id: 'idle', file: IDLE, name: 'waits' },
    { id: 'loose', file: LOOSE, name: 'reads' },
  ],
  modules: [
    { file: 'lib/read.ts', blocks: [block('read', [4])] },
    { file: 'packages/a/src/add.ts', blocks: [block('add', [0, 1, 2, 4])] },
    { file: 'packages/a/src/sub.ts', blocks: [block('sub', [])] },
    { file: 'packages/b/src/send.ts', blocks: [block('send', [1])] },
  ],
};

function block(name: string, tests: readonly number[]) {
  return { kind: 'function', name, path: 'entry', startLine: 1, endLine: 3, source: true, crossings: tests.map((test) => ({ test, distance: 0 })) };
}

async function recordIn(at: string, suite: string | undefined) {
  const file = testCoverageFile(at, suite === undefined ? {} : { suite });
  await mkdir(dirname(file), { recursive: true });
  const tests = [ONE, CROSS, IDLE, LOOSE].map((test) => ({ file: test, complete: true, preconditions: [] }));
  await writeTestCoverage(file, { version: 3, instrumentation: INSTRUMENTATION_ID, tests, modules: [] }, {
    index: encodeAsSetExecutionIndex(INDEX as Parameters<typeof encodeAsSetExecutionIndex>[0]),
  });
}

async function checkout(config?: object): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'variance-covering-test-facts-'));
  execFileSync('git', ['init', '--quiet', root]);
  for (const name of ['a', 'b']) {
    await mkdir(join(root, 'packages', name, 'src'), { recursive: true });
    await writeFile(join(root, 'packages', name, 'package.json'), JSON.stringify({ name: `@shop/${name}` }));
  }
  if (config !== undefined) await writeFile(join(root, 'variance.config.json'), JSON.stringify(config));
  return root;
}

let cache: string;
let previous: string | undefined;
const made: string[] = [];

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-covering-test-facts-cache-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
});

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  for (const at of [cache, ...made]) await rm(at, { recursive: true, force: true });
});

async function ask(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => (out += text), err: (text) => (err += text) });
  return { code, out, err };
}

describe('a test file asked of a repository that declares no suite kinds', () => {
  let root: string;
  beforeAll(async () => {
    root = await checkout();
    made.push(root);
    await recordIn(root, undefined);
  });

  it('says its case entered one module of one package', async () => {
    const { err } = await ask(['covering', '--file', ONE, '--root', root]);

    expect(err).toContain('Its cases entered 1 module, in 1 package: @shop/a. Of their 1 recorded run, 1 entered one module, 0 entered more than one package.');
  });

  it('says its cases entered two packages, and how many of them crossed one', async () => {
    const { err } = await ask(['covering', '--file', CROSS, '--root', root]);

    expect(err).toContain('Its cases entered 2 modules, in 2 packages: @shop/a, @shop/b. Of their 2 recorded runs, 1 entered one module, 1 entered more than one package.');
  });

  it('says a case that entered no region entered none, which is no package', async () => {
    const { err } = await ask(['covering', '--file', IDLE, '--root', root]);

    expect(err).toContain('Its cases entered no function.');
  });

  it('counts a module outside every package apart, and not as a second package', async () => {
    const { err } = await ask(['covering', '--file', LOOSE, '--root', root]);

    expect(err).toContain('Its cases entered 2 modules, in 1 package: @shop/a, and 1 module in none. Of their 1 recorded run, 0 entered one module, 0 entered more than one package.');
  });

  it('says what the record does not hold, and prints no kind of test', async () => {
    const { err } = await ask(['covering', '--file', CROSS, '--root', root]);

    expect(err).toContain('Whether a case opened a page or started another process is not read here.');
    expect(err).not.toMatch(/\b(unit|integration|e2e|end to end|visual)\b/u);
  });

  it('carries the facts under `--format json`', async () => {
    const { out } = await ask(['covering', '--file', CROSS, '--root', root, '--format', 'json']);

    expect(JSON.parse(out)).toEqual({
      refused: 'test',
      entered: { cases: 2, idle: 0, modules: 2, packages: ['@shop/a', '@shop/b'], more: 0, unpackaged: 0, oneModule: 1, crossing: 1 },
    });
  });
});

describe('a test file of a suite declared `unit`', () => {
  let root: string;
  beforeAll(async () => {
    root = await checkout({ suites: { unit: { kind: 'unit' } } });
    made.push(root);
    await recordIn(root, 'unit');
  });

  it('keeps `unit`, and is named as disagreeing when a case entered more than one package', async () => {
    const { out } = await ask(['covering', '--file', CROSS, '--root', root]);

    expect(out).toMatch(/^unit \(unit\): /u);
    expect(out).toContain('The suite declares `unit`, and 1 of the 2 recorded runs of its cases entered more than one package.');
  });

  it('is not named when every case stayed in one package', async () => {
    const { out } = await ask(['covering', '--file', ONE, '--root', root]);

    expect(out).toMatch(/^unit \(unit\): /u);
    expect(out).not.toContain('The suite declares');
  });

  it('carries the disagreement under `--format json`', async () => {
    const { out } = await ask(['covering', '--file', CROSS, '--root', root, '--format', 'json']);

    const [unit] = (JSON.parse(out) as { suites: Record<string, unknown>[] }).suites;
    expect(unit!['entered']).toMatchObject({ crossing: 1 });
    expect(unit!['disagrees']).toBe('1 of the 2 recorded runs of its cases entered more than one package');
  });
});
