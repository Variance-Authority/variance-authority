import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { selectOutput } from './select-command.js';
import { indexOutput } from './index-command.js';

/**
 * `variance select` over a file a Vite `import.meta.glob` matches. The pattern
 * is the import: the module that writes it could load every file below the
 * directory it names that ends as it does, so one edited, added or removed
 * selects the tests that loaded that module.
 */
describe('a changed file an `import.meta.glob` pattern matches', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-glob-cache-')));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  const PATTERNS = {
    eager: "import.meta.glob('./parts/*.ts', { eager: true })",
    lazy: "import.meta.glob('./parts/*.ts')",
    excluding: "import.meta.glob(['./parts/*.ts', '!./parts/draft.ts'], { eager: true })",
  };
  const edit = (root: string) => write(root, 'src/parts/a.ts', 'export const a = 2;\n');
  const add = (root: string) => write(root, 'src/parts/b.ts', 'export const b = 1;\n');
  const remove = (root: string) => rmSync(join(root, 'src/parts/a.ts'));

  it.each([
    { name: 'edited, loaded eagerly', glob: PATTERNS.eager, change: edit },
    { name: 'edited, loaded lazily', glob: PATTERNS.lazy, change: edit },
    { name: 'edited, one of several patterns', glob: PATTERNS.excluding, change: edit },
    { name: 'edited, a wildcard repeated by a `+`', glob: "import.meta.glob('./parts/[ab]+.ts')", change: edit },
    { name: 'added', glob: PATTERNS.eager, change: add },
    { name: 'added, loaded lazily', glob: PATTERNS.lazy, change: add },
    { name: 'removed', glob: PATTERNS.eager, change: remove },
  ])('runs the test that loaded the pattern, and not the other: $name', async ({ glob, change }) => {
    const root = await recorded(glob);

    change(root);

    // The plain format lists what is skipped.
    expect((await selectOutput({ cwd: root, format: 'plain' })).out).toBe('src/other.test.ts\n');
  });

  it.each([
    { name: 'removed', change: remove },
    { name: 'renamed out of the directory', change: (root: string) => renameSync(join(root, 'src/parts/a.ts'), join(root, 'src/a.ts')) },
    {
      name: 'untracked and ignored, still on the disk',
      change: (root: string) => {
        execFileSync('git', ['rm', '--quiet', '--cached', 'src/parts/a.ts'], { cwd: root });
        write(root, '.gitignore', 'src/parts/a.ts\n');
      },
    },
  ])('runs the test that loaded a lazy pattern, for a match the recording never loaded: $name', async ({ change }) => {
    const root = await recorded(PATTERNS.lazy, []);

    change(root);

    expect((await selectOutput({ cwd: root, format: 'plain' })).out).toBe('src/other.test.ts\n');
  });

  /** Vite leaves these out. The index reads no more of a pattern than its directory and its ending, so it runs a test it need not. */
  it.each([
    { name: 'the pattern excludes', glob: PATTERNS.excluding, file: 'src/parts/draft.ts' },
    { name: 'the pattern stops above', glob: PATTERNS.eager, file: 'src/parts/deep/c.ts' },
  ])('runs the test for an added file $name', async ({ glob, file }) => {
    const root = await recorded(glob);

    write(root, file, 'export const c = 1;\n');

    expect((await selectOutput({ cwd: root, format: 'plain' })).out).toBe('src/other.test.ts\n');
  });

  it.each([
    { name: 'outside the directory the pattern names', file: 'src/elsewhere/c.ts' },
    { name: 'that ends as the pattern does not', file: 'src/parts/c.js' },
  ])('runs neither test for an added file $name', async ({ file }) => {
    const root = await recorded(PATTERNS.eager);

    write(root, file, 'export const c = 1;\n');

    expect((await selectOutput({ cwd: root, format: 'plain' })).out).toBe('src/other.test.ts\nsrc/registry.test.ts\n');
  });
});

const PART = 'export const a = 1;\n';
const OTHER = 'export const other = 1;\n';

/** A checkout whose `src/registry.ts` loads its parts by `glob`, its index built, and a record at its head in which the registry's test ran `loaded`. */
async function recorded(glob: string, loaded: readonly string[] = ['src/parts/a.ts']): Promise<string> {
  const registry = `export const parts = ${glob};\n`;
  const root = mkdtempSync(join(tmpdir(), 'va-select-glob-'));
  const git = (args: readonly string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git(['init', '--quiet', '--initial-branch', 'main']);
  git(['config', 'user.email', 'fixture@example.test']);
  git(['config', 'user.name', 'Fixture']);
  const all: Record<string, string> = {
    'src/parts/a.ts': PART,
    'src/registry.ts': registry,
    'src/other.ts': OTHER,
    'src/registry.test.ts': "import { expect, it } from 'vitest';\nimport { parts } from './registry';\nit('holds a part', () => expect(Object.keys(parts)).toHaveLength(1));\n",
    'src/other.test.ts': "import { expect, it } from 'vitest';\nimport { other } from './other';\nit('is one', () => expect(other).toBe(1));\n",
    'package.json': JSON.stringify({ name: 'fixture' }),
  };
  for (const [file, text] of Object.entries(all)) write(root, file, text);
  git(['add', '-A']);
  git(['commit', '--quiet', '-m', 'the text these line numbers are coordinates in']);
  const module = (file: string, text: string, test: string): TestCoverage['modules'][number] => ({
    file,
    sourceDigest: digestString(text),
    instrumented: true,
    blocks: [{ ordinal: 0, kind: 'module', digest: digestString('module'), name: file, path: 'module', startLine: 1, endLine: 1, source: true, testFiles: [test] }],
  });
  await writeTestCoverage(testCoverageFile(root), {
    version: 3,
    instrumentation: 'fixture',
    commit: git(['rev-parse', 'HEAD']),
    tests: [
      { file: 'src/other.test.ts', complete: true, startedPrograms: [], preconditions: [] },
      { file: 'src/registry.test.ts', complete: true, startedPrograms: [], preconditions: [] },
    ],
    modules: [
      module('src/other.ts', OTHER, 'src/other.test.ts'),
      ...loaded.map((file) => module(file, PART, 'src/registry.test.ts')),
      module('src/registry.ts', registry, 'src/registry.test.ts'),
    ],
  });
  process.chdir(root);
  await indexOutput({ cwd: root });
  return root;
}

function write(root: string, file: string, text: string): void {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}
