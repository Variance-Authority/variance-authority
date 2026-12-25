import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { vi } from 'vitest';
import { PUSH, cloneOf, git, publishTo, pushedMainline, shareConfig, writeAll } from './mainline-fixture.js';
import { moduleOf } from './select-leg-record.fixture.js';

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
  const { dir, origin, commit: recorded } = await pushedMainline(home, 'recorded', {
    'src/total.ts': total,
    ...files,
    ...entered,
    'src/other.ts': OTHER,
    'test/total.test.ts': TOTAL_TEST,
    'test/other.test.ts': OTHER_TEST,
    'variance.config.json': JSON.stringify({
      suites: { unit: { kind: 'unit', carry: 'share', ...(before === undefined ? {} : { before }) } },
      share: shareConfig(home).share,
    }),
  });

  await writeTestCoverage(testCoverageFile(dir, { suite: 'unit' }), {
    version: 3,
    instrumentation: 'fixture',
    commit: recorded,
    tests: [
      { file: 'test/other.test.ts', complete: true, preconditions: [] },
      { file: 'test/total.test.ts', complete: true, preconditions: preconditions.map((file) => ({ name: file, digest: digestString(file) })) },
    ],
    modules: [
      moduleOf('src/other.ts', OTHER, 3, ['test/other.test.ts'], 'other'),
      moduleOf('src/total.ts', total, 3, ['test/total.test.ts'], 'total'),
      ...Object.entries(entered).map(([file, source]) => moduleOf(file, source, 3, ['test/total.test.ts'], file)),
    ],
  });
  await publishTo(home, dir, recorded, PUSH, 'mainline main');
  return { dir, origin, recorded };
}

/** A commit on the mainline past its record, pushed and not recorded: each file written with its source. */
export async function landed(dir: string, files: Readonly<Record<string, string>>): Promise<void> {
  await writeAll(dir, files);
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
