import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { vi } from 'vitest';
import { PUSH, cloneOf, git, publishTo, shareConfig } from './mainline-fixture.js';

/**
 * A mainline of two folders, one test each, that moves past the record it
 * published, and a clone of it on a branch: `total` (package A) and `other`
 * (package B). `home` is the temporary directory all of it is written under.
 */

export const TOTAL = 'export function total(price: number): number {\n  return price * 0.9;\n}\n';
export const OTHER = 'export function other(price: number): number {\n  return price + 1;\n}\n';
export const TOTAL_TEST = "import { total } from '../src/total';\nit('totals', () => total(1));\n";
export const OTHER_TEST = "import { other } from '../src/other';\nit('others', () => other(1));\n";
export const PADDED = "import pad from 'left-pad';\nexport function total(price: number): number {\n  return pad(price) * 0.9;\n}\n";

/**
 * The mainline at its published record: both folders committed, pushed, and
 * the record a whole run there made published, in which each test entered its
 * own folder's module and nothing else. `total` replaces its module, and
 * `files` are written beside; so are `entered`, which `total`'s test entered.
 * `preconditions` are the files `total`'s test declared.
 */
export async function mainlineAt(
  home: string,
  { total = TOTAL, files = {}, entered = {}, before, preconditions = [] }: {
    total?: string; files?: Readonly<Record<string, string>>; entered?: Readonly<Record<string, string>>; before?: readonly string[]; preconditions?: readonly string[];
  } = {},
): Promise<{ dir: string; origin: string; recorded: string }> {
  const origin = join(home, 'origin.git');
  const dir = join(home, 'ci');
  await git(home, 'init', '--quiet', '--bare', '--initial-branch', 'main', origin);
  await git(home, 'init', '--quiet', '--initial-branch', 'main', dir);
  await git(dir, 'config', 'user.email', 'fixture@example.test');
  await git(dir, 'config', 'user.name', 'Fixture');
  await mkdir(join(dir, 'src'));
  await mkdir(join(dir, 'test'));
  await writeFile(join(dir, 'src/total.ts'), total);
  for (const [file, source] of Object.entries({ ...files, ...entered })) await writeFile(join(dir, file), source);
  await writeFile(join(dir, 'src/other.ts'), OTHER);
  await writeFile(join(dir, 'test/total.test.ts'), TOTAL_TEST);
  await writeFile(join(dir, 'test/other.test.ts'), OTHER_TEST);
  await writeFile(join(dir, 'variance.config.json'), JSON.stringify({
    suites: { unit: { kind: 'unit', carry: 'share', ...(before === undefined ? {} : { before }) } },
    share: shareConfig(home).share,
  }));
  await git(dir, 'add', '-A');
  await git(dir, 'commit', '--quiet', '-m', 'recorded');
  const recorded = await git(dir, 'rev-parse', 'HEAD');
  await git(dir, 'remote', 'add', 'origin', origin);
  await git(dir, 'push', '--quiet', 'origin', 'main');
  await git(dir, 'fetch', '--quiet', 'origin');

  await writeTestCoverage(testCoverageFile(dir, { suite: 'unit' }), {
    version: 3,
    instrumentation: 'fixture',
    commit: recorded,
    tests: [
      { file: 'test/other.test.ts', complete: true, preconditions: [] },
      { file: 'test/total.test.ts', complete: true, preconditions: preconditions.map((file) => ({ name: file, digest: digestString(file) })) },
    ],
    modules: [
      moduleOf('src/other.ts', 'other', OTHER, 'test/other.test.ts'),
      moduleOf('src/total.ts', 'total', total, 'test/total.test.ts'),
      ...Object.entries(entered).map(([file, source]) => moduleOf(file, file, source, 'test/total.test.ts')),
    ],
  });
  await publishTo(home, dir, recorded, PUSH, 'mainline main');
  return { dir, origin, recorded };
}

/** `file` holding `source`: its module and the function `name` in it, both entered by `test` alone. */
function moduleOf(file: string, name: string, source: string, test: string) {
  return {
    file,
    sourceDigest: digestString(source),
    instrumented: true,
    blocks: [{
      ordinal: 0, kind: 'module' as const, digest: digestString('module'), name: '', path: 'module',
      startLine: 1, endLine: 3, source: true, testFiles: [test],
    }, {
      ordinal: 1, owner: 0, kind: 'function' as const, digest: digestString(name), name, path: name,
      startLine: 1, endLine: 3, source: true, testFiles: [test],
    }],
  };
}

/** A commit on the mainline past its record, pushed and not recorded: each file written with its source. */
export async function landed(dir: string, files: Readonly<Record<string, string>>): Promise<void> {
  for (const [file, source] of Object.entries(files)) {
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await writeFile(join(dir, file), source);
  }
  await git(dir, 'add', '-A');
  await git(dir, 'commit', '--quiet', '-m', `lands ${Object.keys(files).join(', ')}`);
  await git(dir, 'push', '--quiet', 'origin', 'main');
}

/** A clone of the mainline as it is now, on a branch of its own with one commit: `file` rewritten to `source`, or deleted. */
export async function branchedAt(home: string, origin: string, file: string, source: string | undefined): Promise<string> {
  const clone = await cloneOf(home, origin);
  await git(clone, 'checkout', '--quiet', '-b', 'mine');
  if (source === undefined) await git(clone, 'rm', '--quiet', file);
  else {
    await writeFile(join(clone, file), source);
    await git(clone, 'add', file);
  }
  await git(clone, '-c', 'user.name=Dev', '-c', 'user.email=dev@example.test', 'commit', '--quiet', '-am', `mine ${file}`);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
  return clone;
}
