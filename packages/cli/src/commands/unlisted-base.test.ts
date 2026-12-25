import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';
import { selectSuite } from './select-command.js';

// A workstation's selection brings the index up to the checkout; CI's does not.
vi.mock('ci-info', () => ({ isCI: false }));

/**
 * A project whose `tsconfig` extends an installed base, which Git does not
 * list, and maps `@app/*` to its own source: who imports an aliased file, and
 * which tests a new file that takes the alias over selects.
 */

const cwd = process.cwd();
let root = '';

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-unlisted-base-cache-')));
  root = checkout(FILES);
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

const FLAGS = 'src/flags/index.ts';
const CART = 'src/cart.ts';
const CART_TEST = 'test/cart.test.ts';
const OTHER_TEST = 'test/other.test.ts';
const FILES = {
  'node_modules/@acme/tsconfig/package.json': JSON.stringify({ name: '@acme/tsconfig', version: '1.0.0' }),
  'node_modules/@acme/tsconfig/base.json': JSON.stringify({ compilerOptions: { strict: true } }),
  'tsconfig.json': JSON.stringify({ extends: '@acme/tsconfig/base.json', compilerOptions: { paths: { '@app/*': ['./src/*'] } } }),
  [FLAGS]: 'export const discounted = false;\n',
  [CART]: "import { discounted } from '@app/flags';\nexport const cart = discounted;\n",
  [CART_TEST]: "import { cart } from '../src/cart';\nit('has a cart', () => expect(cart).toBe(false));\n",
  'src/other.ts': 'export const other = 1;\n',
  [OTHER_TEST]: "import { other } from '../src/other';\nit('has another', () => expect(other).toBe(1));\n",
};

/** The record a run of both tests left at `HEAD`, each entering its own modules. */
async function recorded(): Promise<void> {
  const entered = (file: keyof typeof FILES, test: string) => ({
    file,
    sourceDigest: digestString(FILES[file]),
    instrumented: true,
    blocks: [{ ordinal: 0, kind: 'module' as const, digest: digestString(file), name: file, path: 'module', startLine: 1, endLine: 2, source: true, testFiles: [test] }],
  });
  await writeTestCoverage(testCoverageFile(root), {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    tests: [CART_TEST, OTHER_TEST].map((file) => ({ file, complete: true, startedPrograms: [], preconditions: [] })),
    modules: [entered(CART, CART_TEST), entered(FLAGS, CART_TEST), entered('src/other.ts', OTHER_TEST)],
  });
}

describe('a tsconfig that extends an installed base', () => {
  it('has `ask uses` list the importer its own alias leads from', async () => {
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'discounted']);

    expect(out).toMatch(/^src\/cart\.ts:1\b/m);
    expect(code).toBe(EXIT_CLEAN);
  });

  it('selects the test a new file reaches by taking an alias over, and still skips the other', async () => {
    await recorded();
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    // `@app/flags` named `src/flags/index.ts`; a file of the name is tried before a directory.
    writeFileSync(join(root, 'src/flags.ts'), 'export const discounted = true;\n');

    expect([...(await selectSuite({ root })).skip]).toEqual([OTHER_TEST]);
  });
});
