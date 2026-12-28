// compass: variance-authority.reach
/** A repository of one module and two tests, and the run of those tests a runner's teardown would land. */

import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { promisify } from 'node:util';
import { digestString } from '../digest.js';
import type { TestCoverage } from './coverage.js';
import { sourceCut } from './coverage-rows.js';

export const FILE = 'src/two.ts';
export const COMMITTED = [
  'export function first(value) {',
  '  return value + 1;',
  '}',
  '',
  'export function second(value) {',
  '  return value * 2;',
  '}',
  '',
].join('\n');
/** An edit that moves every line down one and changes nothing that runs. */
export const NOTED = `// scratch\n${COMMITTED}`;
/** An edit to `first`'s body. */
export const FIRST_EDITED = COMMITTED.replace('value + 1', 'value + 10');
export const TESTS = ['test/first.test.ts', 'test/second.test.ts'];

/** What each test file holds: nothing reads it back but its own digest. */
const TEST_TEXT = "import '../src/two.js';\n";

export interface Checkout {
  readonly root: string;
  readonly cacheRoot: string;
  readonly commit: string;
  readonly git: (...args: string[]) => Promise<string>;
}

export async function checkout<T>(run: (at: Checkout) => Promise<T>): Promise<T> {
  const scratch = await realpath(await mkdtemp(resolve(tmpdir(), 'variance-landing-')));
  const root = resolve(scratch, 'repository');
  const cacheRoot = resolve(scratch, 'cache');
  try {
    for (const [file, text] of [[FILE, COMMITTED], ...TESTS.map((test) => [test, TEST_TEXT] as const)] as const) {
      await mkdir(dirname(resolve(root, file)), { recursive: true });
      await writeFile(resolve(root, file), text, 'utf8');
    }
    const git = async (...args: string[]): Promise<string> =>
      (await promisify(execFile)('git', args, { cwd: root })).stdout.trim();
    await git('init', '--quiet');
    await git('config', 'user.email', 'fixture@example.invalid');
    await git('config', 'user.name', 'Fixture');
    await git('add', '--all');
    await git('commit', '--quiet', '--message', 'two functions');
    return await run({ root, cacheRoot, commit: await git('rev-parse', 'HEAD'), git });
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** A run over `text`, its rows cut from it as a seam cuts them, labelled with `commit`. Each test enters the module and the function it is named for. */
export function recording(text: string, commit: string | undefined): TestCoverage {
  const cut = sourceCut(text, FILE, 'presence')!;
  const enters: Readonly<Record<string, readonly string[]>> = { '': TESTS, first: ['test/first.test.ts'], second: ['test/second.test.ts'] };
  return {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    ...(commit === undefined ? {} : { commit }),
    tests: TESTS.map((file) => ({ file, complete: true, start: Date.now() + 1_000, preconditions: [{ name: file, digest: digestString(TEST_TEXT) }] })),
    modules: [{
      file: FILE,
      sourceDigest: digestString(text),
      instrumented: true,
      blocks: cut.rows.map((row) => ({ ...row, testFiles: enters[row.name] ?? [] })),
    }],
  };
}
