import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { beforeOf, declaredSuites, parseBefore, parseSuites } from './suites.js';
import { readTestCoverage, writeTestCoverage } from './coverage-snapshot.js';
import { readableTestCoverage } from './nearest-record.js';
import { seedTestCoverage } from './seed-record.js';
import { testCoverageFile } from './record-location.js';
import { withIndexLock } from './index-lock.js';
import type { TestCoverage } from './coverage.js';

/** {@link seedTestCoverage} of the record at `file`, in a hold of its own. */
async function seedAt(file: string, ...rest: Parameters<typeof seedTestCoverage> extends [unknown, ...infer Rest] ? Rest : never) {
  const seeded = await withIndexLock(file, (lock) => seedTestCoverage(lock, ...rest));
  return seeded.held ? seeded.value : undefined;
}

async function repository(config?: unknown): Promise<string> {
  const at = await mkdtemp(resolve(tmpdir(), 'va-suites-'));
  execFileSync('git', ['init', '--quiet', at]);
  if (config !== undefined) await writeFile(resolve(at, 'variance.config.json'), JSON.stringify(config));

  return at;
}

const SUITES = { suites: { unit: { kind: 'unit' }, stories: { kind: 'visual' } } };

describe('the suites a repository declares', () => {
  test('are read from the root config, sorted by name', async () => {
    const at = await repository(SUITES);

    expect(declaredSuites(at)).toEqual([
      { name: 'stories', kind: 'visual' },
      { name: 'unit', kind: 'unit' },
    ]);
  });

  test('carry the carrier each one names, and none for a record that stays on the machine', () => {
    expect(parseSuites({ unit: { kind: 'unit', carry: 'actions-cache' }, stories: { kind: 'visual' } }, 'here.json')).toEqual([
      { name: 'stories', kind: 'visual' },
      { name: 'unit', kind: 'unit', carry: 'actions-cache' },
    ]);
  });

  test('are absent, not empty, when the config declares none or there is no config', async () => {
    expect(declaredSuites(await repository({ project: 'p' }))).toBeUndefined();
    expect(declaredSuites(await repository())).toBeUndefined();
  });

  test.each([
    [[], '"suites" must be an object from each suite\'s name to its kind, not []'],
    [{}, '"suites" declares no suite'],
    [{ '../up': { kind: 'unit' } }, '"suites.../up" is not a suite name'],
    [{ '.work': { kind: 'unit' } }, '"suites..work" is not a suite name'],
    [{ unit: { kind: 'smoke' } }, '"suites.unit" must be { "kind": "unit" | "integration" | "e2e" | "visual" | "job", "carry"?: "actions-cache" | "share", "before"?: [paths], "ignore"?: [globs], "relations"?: boolean, "precision"?: "file" | "symbol" | "file-use" | "function-use" | "region-use" }, not {"kind":"smoke"}'],
    [{ e2e: { kind: 'e2e', relations: 'no' } }, '"suites.e2e" must be { "kind"'],
    [{ unit: { kind: 'unit', carry: 'artifact' } }, '"suites.unit" must be { "kind"'],
    [{ unit: { kind: 'unit', precision: 'package' } }, '"suites.unit" must be { "kind"'],
    [{ e2e: { kind: 'e2e', relations: false, precision: 'symbol' } }, '"suites.e2e.precision" is "symbol", read from the import graph, and the suite declines the graph with "relations": false'],
    [{ unit: { kind: 'unit', runner: 'jest' } }, '"suites.unit" must be { "kind"'],
    [{ unit: 'unit' }, '"suites.unit" must be { "kind"'],
    [{ unit: { kind: 'unit', before: [] } }, '"suites.unit.before" must be a non-empty list of paths, not []'],
    [{ unit: { kind: 'unit', before: ['vitest.config.ts', 3] } }, '"suites.unit.before" must be a non-empty list of paths'],
    [{ unit: { kind: 'unit', before: 'vitest.config.ts' } }, '"suites.unit.before" must be a non-empty list of paths'],
    [{ unit: { kind: 'unit', ignore: [] } }, '"suites.unit.ignore" must be a non-empty list of globs, not []'],
    [{ unit: { kind: 'unit', ignore: '**/*.css' } }, '"suites.unit.ignore" must be a non-empty list of globs'],
    [{ unit: { kind: 'unit', ignore: ['**/*.css', ''] } }, '"suites.unit.ignore" must be a non-empty list of globs'],
  ])('refuse %j', (value, message) => {
    expect(() => parseSuites(value, 'here.json')).toThrow(`here.json: ${message}`);
  });
});

describe('whether a suite asks the graph about a file its record did not measure', () => {
  test('is declared on the suite, and absent when it says nothing', () => {
    expect(
      parseSuites({ e2e: { kind: 'e2e', relations: false, before: ['apps/web'] }, unit: { kind: 'unit' } }, 'here.json'),
    ).toEqual([
      { name: 'e2e', kind: 'e2e', before: ['apps/web'], relations: false },
      { name: 'unit', kind: 'unit' },
    ]);
  });
});

describe('which changed files a suite ignores', () => {
  test('is declared on the suite, and absent when it says nothing', () => {
    expect(parseSuites({ unit: { kind: 'unit', ignore: ['**/*.css', '**/*.png'] }, stories: { kind: 'visual' } }, 'here.json')).toEqual([
      { name: 'stories', kind: 'visual' },
      { name: 'unit', kind: 'unit', ignore: ['**/*.css', '**/*.png'] },
    ]);
  });
});

describe('how precisely a suite selects', () => {
  test('is declared on the suite, and absent when it says nothing', () => {
    expect(parseSuites({ e2e: { kind: 'e2e', precision: 'file-use' }, unit: { kind: 'unit' } }, 'here.json')).toEqual([
      { name: 'e2e', kind: 'e2e', precision: 'file-use' },
      { name: 'unit', kind: 'unit' },
    ]);
  });
});

describe('what a suite rests on before reach', () => {
  test('is declared on the suite, beside its kind', () => {
    expect(parseSuites({ unit: { kind: 'unit', before: ['vitest.config.ts', 'test/setup.ts'] } }, 'here.json')).toEqual([
      { name: 'unit', kind: 'unit', before: ['vitest.config.ts', 'test/setup.ts'] },
    ]);
  });

  test('is what every suite rests on, then what this one does', async () => {
    const at = await repository({
      before: ['.nvmrc', '.github/workflows'],
      suites: { unit: { kind: 'unit', before: ['vitest.config.ts'] }, stories: { kind: 'visual' } },
    });

    expect(beforeOf(at, 'unit')).toEqual(['.nvmrc', '.github/workflows', 'vitest.config.ts']);
    expect(beforeOf(at, 'stories')).toEqual(['.nvmrc', '.github/workflows']);
    expect(beforeOf(at, undefined)).toEqual(['.nvmrc', '.github/workflows']);
  });

  test('is nothing when nothing is declared', async () => {
    expect(beforeOf(await repository(SUITES), 'unit')).toEqual([]);
    expect(beforeOf(await repository(), undefined)).toEqual([]);
  });

  test.each([
    [[], '"before" must be a non-empty list of paths, not []'],
    [['.nvmrc', ''], '"before" must be a non-empty list of paths'],
    [{ unit: ['.nvmrc'] }, '"before" must be a non-empty list of paths'],
    [['.nvmrc', '/etc/hosts'], '"before" must name paths from the repository\'s root, not "/etc/hosts"'],
  ])('refuses a run-wide %j', (value, message) => {
    expect(() => parseBefore(value, 'before', 'here.json')).toThrow(`here.json: ${message}`);
  });
});

describe('where a suite records', () => {
  test('a repository that declares no suites keeps its one record', async () => {
    const at = await repository({ project: 'p' });

    expect(testCoverageFile(at, { cacheRoot: '/cache' }).endsWith('/coverage.bin')).toBe(true);
    expect(testCoverageFile(at, { cacheRoot: '/cache' })).not.toContain('/suites/');
  });

  test('each declared suite records in a directory of its own', async () => {
    const at = await repository(SUITES);
    const unit = testCoverageFile(at, { suite: 'unit', cacheRoot: '/cache' });
    const stories = testCoverageFile(at, { suite: 'stories', cacheRoot: '/cache' });

    expect(unit.endsWith('/suites/unit/coverage.bin')).toBe(true);
    expect(stories.endsWith('/suites/stories/coverage.bin')).toBe(true);
  });

  test('a suite the config does not declare is refused, and the refusal lists what it does', async () => {
    const at = await repository(SUITES);

    expect(() => testCoverageFile(at, { suite: 'checkout' })).toThrow(
      `the suite "checkout" is not declared in ${resolve(at, 'variance.config.json')}, which declares "stories", "unit"`,
    );
  });

  test('a name the only declared suite does not answer to is refused', async () => {
    const at = await repository({ suites: { unit: { kind: 'unit' } } });

    expect(() => testCoverageFile(at, { suite: 'units' })).toThrow('the suite "units" is not declared');
  });

  test('the only declared suite brings its own `before` to a reader that names none', async () => {
    const at = await repository({ before: ['.nvmrc'], suites: { unit: { kind: 'unit', before: ['vitest.config.ts'] } } });

    expect(beforeOf(at, undefined)).toEqual(['.nvmrc', 'vitest.config.ts']);
  });

  test('once any suite is declared, naming none is refused', async () => {
    const at = await repository(SUITES);

    expect(() => testCoverageFile(at)).toThrow('declares the suites "stories", "unit", and none is named');
  });

  test('the only declared suite is the one a run that names none records into', async () => {
    const at = await repository({ suites: { unit: { kind: 'unit' } } });

    expect(testCoverageFile(at)).toBe(testCoverageFile(at, { suite: 'unit' }));
  });

  test('naming a suite in a repository that declares none is refused', async () => {
    const at = await repository({ project: 'p' });

    expect(() => testCoverageFile(at, { suite: 'unit' })).toThrow(
      `the suite "unit" is named, and ${resolve(at, 'variance.config.json')} declares no suites`,
    );
  });
});

describe('a worktree and its suites', () => {
  const snapshot: TestCoverage = {
    version: 3,
    instrumentation: 'probe-recipe',
    tests: [{ file: 'a.test.ts', complete: true, preconditions: [] }],
    modules: [],
  };

  async function layered(): Promise<{ primary: string; path: string; cacheRoot: string }> {
    const at = await mkdtemp(resolve(tmpdir(), 'va-suite-layers-'));
    const primary = resolve(at, 'primary');
    await mkdir(resolve(primary, '.git', 'worktrees', 'feature'), { recursive: true });
    const path = resolve(at, 'feature');
    await mkdir(path, { recursive: true });
    await writeFile(resolve(path, '.git'), `gitdir: ${resolve(primary, '.git', 'worktrees', 'feature')}\n`);
    for (const where of [primary, path]) {
      await writeFile(resolve(where, 'variance.config.json'), JSON.stringify(SUITES));
    }

    return { primary, path, cacheRoot: resolve(at, 'cache') };
  }

  test('seeds a suite from the same suite under the base', async () => {
    const { primary, path, cacheRoot } = await layered();
    await writeTestCoverage(testCoverageFile(primary, { suite: 'unit', cacheRoot }), snapshot);
    const file = testCoverageFile(path, { suite: 'unit', cacheRoot });

    await seedAt(file, path, snapshot.instrumentation, cacheRoot);

    expect((await readTestCoverage(file)).tests).toEqual(snapshot.tests);
  });

  test('never seeds one suite from another suite', async () => {
    const { primary, path, cacheRoot } = await layered();
    await writeTestCoverage(testCoverageFile(primary, { suite: 'unit', cacheRoot }), snapshot);
    const stories = testCoverageFile(path, { suite: 'stories', cacheRoot });

    await seedAt(stories, path, snapshot.instrumentation, cacheRoot);

    await expect(stat(stories)).rejects.toThrow();
  });

  test('a reader of one suite finds that suite under the base', async () => {
    const { primary, path, cacheRoot } = await layered();
    await writeTestCoverage(testCoverageFile(primary, { suite: 'stories', cacheRoot }), snapshot);

    expect(await readableTestCoverage(path, { suite: 'stories', cacheRoot }))
      .toBe(testCoverageFile(primary, { suite: 'stories', cacheRoot }));
  });
});
