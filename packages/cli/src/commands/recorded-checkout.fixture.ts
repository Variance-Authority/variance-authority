import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { landRun } from '@variance-authority/sense/landing';
import { seedTestCoverage } from '@variance-authority/sense/mainline';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { withIndexLock } from '@variance-authority/sense/record-upkeep';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { onTestFinished, vi } from 'vitest';
import { PUSH, git, publishTo, shareConfig } from './mainline-fixture.js';
import { recordOfRun } from './select-evidence.fixture.js';

export const SUITE = { suite: 'unit' } as const;
export const AS_DEV = ['-c', 'user.name=Dev', '-c', 'user.email=dev@example.test'] as const;
/** The functions each test entered, by source file. */
export type Entered = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;
export type Files = Readonly<Record<string, string>>;

export const testOf = (name: string) => `test/${name}.test.ts`;
export const sourceOf = (name: string, returned: number) => `export function ${name}() {\n  return ${returned};\n}\n`;
/** A test that imports each named function from the file of its name, and calls it. */
export const testing = (...names: readonly string[]) =>
  `${names.map((name) => `import { ${name} } from '../src/${name}';\n`).join('')}it('runs', () => [${names.map((name) => `${name}()`).join(', ')}]);\n`;

export async function commit(root: string, message: string, files: Files): Promise<string> {
  for (const [file, text] of Object.entries(files)) await writeFile(join(root, file), text);
  await git(root, 'add', '-A');
  await git(root, ...AS_DEV, 'commit', '--quiet', '-m', message);
  return git(root, 'rev-parse', 'HEAD');
}

/** A checkout at the first commit of `main`, pushed to a bare `origin` beside it. */
export async function firstCheckout(
  files: Files, before?: readonly string[],
): Promise<{ readonly home: string; readonly origin: string; readonly ci: string; readonly first: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'variance-recorded-checkout-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const home = await realpath(directory);
  const origin = join(home, 'origin.git');
  const ci = join(home, 'ci');
  await git(home, 'init', '--quiet', '--bare', '--initial-branch', 'main', origin);
  await git(home, 'init', '--quiet', '--initial-branch', 'main', ci);
  await git(ci, 'remote', 'add', 'origin', origin);
  await mkdir(join(ci, 'src'));
  await mkdir(join(ci, 'test'));
  const first = await commit(ci, 'the first commit', {
    'variance.config.json': JSON.stringify({
      suites: { unit: { kind: 'unit', carry: 'share', ...(before === undefined ? {} : { before }) } }, share: shareConfig(home).share,
    }),
    ...files,
  });
  await git(ci, 'push', '--quiet', 'origin', 'main');
  await git(ci, 'fetch', '--quiet', 'origin');
  return { home, origin, ci, first };
}

const runOf = (root: string, at: string, entered: Entered, loadedBefore: readonly string[] = []) => recordOfRun(root, at, Object.entries(entered)
  .map(([name, files]) => ({ test: { file: testOf(name), complete: true, preconditions: [] }, entered: files, loadedBefore: loadedBefore.includes(name) })));

export async function writeRecord(root: string, at: string, entered: Entered, loadedBefore?: readonly string[]): Promise<void> {
  await writeTestCoverage(testCoverageFile(root, SUITE), runOf(root, at, entered, loadedBefore));
}

/** The record `main` publishes of its run at `at`, where the tests `loadedBefore` found their modules loaded. */
export async function publishRecord(
  home: string, ci: string, at: string, entered: Entered, loadedBefore?: readonly string[],
): Promise<void> {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
  await writeRecord(ci, at, entered, loadedBefore);
  await publishTo(home, ci, at, PUSH, 'mainline main', Object.keys(entered).map(testOf).sort());
}

/** Lands a run of some tests over the mainline's record, as a pull request's own job does. */
export async function landTests(root: string, at: string, entered: Entered): Promise<void> {
  const own = testCoverageFile(root, SUITE);
  await withIndexLock(own, (lock) => seedTestCoverage(lock, root, INSTRUMENTATION_ID));
  await landRun(own, runOf(root, at, entered), root);
}
