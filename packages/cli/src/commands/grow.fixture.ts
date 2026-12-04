// compass: variance-authority.reach
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll } from 'vitest';
import { encodeAsSetExecutionIndex, testCoverageFile, writeTestCoverage } from '@variance-authority/sense/test-selection';
import { updateSourceIndex } from '@variance-authority/sense';
import '../bin.fixture.js';
import { main } from '../bin.js';

/**
 * A two-package checkout whose `unit` record holds `packages/a/src/pay.ts`:
 * `pay`, entered by its own package's case `charges`; `fee` and its branch,
 * entered only by package b's case `uses fee`; and `refund`, which no case
 * entered. `charges` also enters `split` in `packages/a/src/split.ts`, `uses fee`
 * also enters `rate` in `packages/a/src/rate.ts`, and no case enters `other` in
 * `packages/b/src/other.ts`.
 */

export const PAY = [
  'export function pay(amount: number): number {',
  '  return amount;',
  '}',
  '',
  'export function fee(amount: number): number {',
  '  if (amount > 10) {',
  '    return 1;',
  '  }',
  '  return 0;',
  '}',
  '',
  'export function refund(amount: number): number {',
  '  return -amount;',
  '}',
  '',
].join('\n');

/** The own test file; `charges` is declared on line 5. */
export const PAY_TEST = "import { it } from 'vitest';\nimport { pay } from './pay';\nimport { split } from './split';\n\nit('charges', () => {\n  pay(split(2));\n});\n";

const USE_TEST = "import { it } from 'vitest';\nimport { fee } from '../../a/src/pay';\n\nit('uses fee', () => {\n  fee(20);\n});\n";

const block = (name: string, startLine: number, endLine: number, tests: readonly number[], kind = 'function', path = 'entry') => ({
  kind, name, path, startLine, endLine, source: true, crossings: tests.map((test) => ({ test, distance: 0 })),
});

/** The record's index: case 0 is package a's `charges`, case 1 package b's `uses fee`. */
export const INDEX = {
  tests: [
    { id: 'c', file: 'packages/a/src/pay.test.ts', name: 'charges', stopped: false },
    { id: 'u', file: 'packages/b/src/use.test.ts', name: 'uses fee', stopped: false },
  ],
  modules: [
    {
      file: 'packages/a/src/pay.ts',
      blocks: [block('pay', 1, 3, [0]), block('fee', 5, 10, [1]), block('fee', 6, 8, [1], 'branch', 'if#0/then'), block('refund', 12, 14, [])],
    },
    { file: 'packages/a/src/rate.ts', blocks: [block('rate', 1, 3, [1])] },
    { file: 'packages/a/src/split.ts', blocks: [block('split', 1, 3, [0])] },
    { file: 'packages/b/src/other.ts', blocks: [block('other', 1, 3, [])] },
  ],
};

/** A checkout holding {@link INDEX} as its `unit` record, under a cache the file's tests share and that is removed after them. */
export function growFixture(): { readonly checkout: () => Promise<string>; readonly grow: (root: string, ...argv: string[]) => Promise<{ readonly code: number; readonly out: string; readonly err: string }> } {
  let cache: string;
  let previous: string | undefined;
  const made: string[] = [];

  beforeAll(async () => {
    cache = await mkdtemp(join(tmpdir(), 'variance-grow-cache-'));
    previous = process.env['VARIANCE_AUTHORITY_CACHE'];
    process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  });

  afterAll(async () => {
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await Promise.all([cache, ...made].map((dir) => rm(dir, { recursive: true, force: true })));
  });

  const checkout = async (): Promise<string> => {
    const at = await mkdtemp(join(tmpdir(), 'variance-grow-'));
    made.push(at);
    const write = async (file: string, text: string) => {
      await mkdir(dirname(join(at, file)), { recursive: true });
      await writeFile(join(at, file), text);
    };
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: at, encoding: 'utf8' });
    git('init', '--quiet', '--initial-branch', 'main');
    await write('package.json', '{"name":"grow-fixture","private":true,"workspaces":["packages/*"]}\n');
    await write('variance.config.json', JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
    await write('packages/a/package.json', '{"name":"a"}\n');
    await write('packages/b/package.json', '{"name":"b"}\n');
    await write('packages/a/src/pay.ts', PAY);
    await write('packages/a/src/split.ts', 'export function split(amount: number): number {\n  return amount / 2;\n}\n');
    await write('packages/a/src/rate.ts', 'export function rate(): number {\n  return 2;\n}\n');
    await write('packages/a/src/pay.test.ts', PAY_TEST);
    await write('packages/b/src/use.test.ts', USE_TEST);
    await write('packages/b/src/other.ts', 'export function other(): number {\n  return 1;\n}\n');
    git('add', '.');
    git('commit', '--quiet', '-m', 'pay');
    // Under CI nothing builds the source index implicitly; the fixture publishes it, as the pipeline's `variance index` step does.
    await updateSourceIndex(at);
    const file = testCoverageFile(at, { suite: 'unit' });
    await mkdir(dirname(file), { recursive: true });
    await writeTestCoverage(file, { version: 3, instrumentation: 'fixture-instrumentation', tests: [], modules: [] }, {
      index: encodeAsSetExecutionIndex(INDEX as Parameters<typeof encodeAsSetExecutionIndex>[0]),
    });
    return at;
  };

  const grow = async (root: string, ...argv: string[]) => {
    let out = '';
    let err = '';
    const code = await main(['grow', '--root', root, ...argv], { out: (text) => (out += text), err: (text) => (err += text) });
    return { code, out, err };
  };

  return { checkout, grow };
}
