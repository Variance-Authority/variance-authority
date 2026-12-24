import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import type { FullConfig, Suite, TestRun } from '@playwright/test/reporter';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SuiteSelection } from '@variance-authority/sense/suites';
import { fileSelection, selectFiles, SkippedFiles } from './file-selection.js';
import ExecutionReporter from './reporter.js';
import { installedPlaywright, placeWholeFiles, reporterArgument } from './whole-file-shard.js';

let root: string;
let said: string[];

beforeEach(async () => {
  root = await mkdtemp(resolve(tmpdir(), 'variance-playwright-shard-'));
  said = [];
  vi.spyOn(process.stderr, 'write').mockImplementation((line) => {
    said.push(String(line));
    return true;
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  delete (globalThis as Record<symbol, unknown>)[Symbol.for('variance-authority:playwright-selection')];
  await rm(root, { recursive: true, force: true });
});

interface Project {
  readonly name: string;
  readonly files: readonly string[];
  readonly dependencies?: readonly string[];
  readonly testDir?: string;
  readonly testIgnore?: readonly (string | RegExp)[];
}

/** A root suite as Playwright hands `preprocess` one: projects, each holding file suites. */
function suiteOf(projects: readonly Project[]): Suite {
  const rootSuite = { type: 'root', title: '', suites: [] as unknown[], allTests: () => [] };
  for (const project of projects) {
    const projectSuite = {
      type: 'project',
      title: project.name,
      parent: rootSuite,
      project: () => ({ name: project.name, dependencies: project.dependencies ?? [], teardown: undefined }),
      suites: [] as unknown[],
      entries: () => projectSuite.suites,
      allTests: () => project.files.map((file) => ({ location: { file: resolve(root, file) } })),
    };
    projectSuite.suites = project.files.map((file) => ({
      type: 'file',
      title: file,
      parent: projectSuite,
      location: { file: resolve(root, file), line: 0, column: 0 },
      suites: [],
    }));
    rootSuite.suites.push(projectSuite);
  }
  return rootSuite as unknown as Suite;
}

/** What one shard keeps: every file suite and project suite it did not exclude, by project and title. */
async function shard(projects: readonly Project[], current: number | undefined, total = 2) {
  const suite = suiteOf(projects);
  const excluded = new Set<unknown>();
  const testRun = { skipSharding: vi.fn(), exclude: vi.fn((target: unknown) => excluded.add(target)) };
  const reporter = new ExecutionReporter({ root, coverageFile: resolve(root, 'coverage.bin') });
  const every = projects.map(({ name, dependencies = [], testDir = '.', testIgnore = [] }) => (
    { name, dependencies, testDir: resolve(root, testDir), testIgnore, testMatch: '**/*.spec.ts' }
  ));
  const config = { shard: current === undefined ? null : { current, total }, version: '1.62.1', projects: every } as unknown as FullConfig;
  await reporter.preprocess({ config, suite, testRun: testRun as unknown as TestRun });
  const kept = suite.suites.flatMap((project) =>
    excluded.has(project) ? [] : project.suites.filter((file) => !excluded.has(file)).map((file) => `${project.title}:${file.title}`),
  );
  return { kept, testRun, excluded };
}

/** What shard `current` of two keeps in a pass that runs `own` of `found`; `placing` is every pass as one, when the run named them. */
async function pass(found: readonly string[], own: readonly string[], current: number, placing?: SuiteSelection['placing']) {
  selectFiles(root, () => Promise.reject(new Error('the pass is set here')));
  const skip = new Set(found.filter((file) => !own.includes(file)));
  fileSelection()!.selection = { whole: new Set(), skip, notes: [], ...(placing === undefined ? {} : { placing }) };
  const dropped = new SkippedFiles();
  const run = found.filter((file) => !dropped.test(resolve(root, file)) && file.endsWith('.spec.ts'));
  const setup = { name: 'setup', files: ['setup/login.spec.ts'], testDir: 'setup', testIgnore: [dropped] };
  const chromium = { name: 'chromium', files: run, dependencies: ['setup'], testDir: 'tests', testIgnore: ['**/legacy/**', dropped] };
  return (await shard([setup, chromium], current)).kept.filter((file) => file.startsWith('chromium:'));
}

const files = ['tests/a.spec.ts', 'tests/b.spec.ts', 'tests/c.spec.ts', 'tests/d.spec.ts'];

describe('the reporter that places a Playwright shard by whole files', () => {
  it('answers the files this shard keeps, so only those are ordered', async () => {
    const suite = suiteOf([{ name: 'chromium', files }]);
    const testRun = { skipSharding: () => {}, exclude: () => {} } as unknown as TestRun;
    const config = { shard: { current: 1, total: 2 } } as unknown as FullConfig;

    const running = await placeWholeFiles({ config, suite, testRun }, root, async () => ({ unread: 'nothing is recorded there' }), () => {}, () => []);

    expect([...running.values()].map((kept) => kept.map((file) => file.title))).toEqual([['tests/a.spec.ts', 'tests/c.spec.ts']]);
  });

  it('leaves a run that asked for no shard alone', async () => {
    const { kept, testRun } = await shard([{ name: 'chromium', files }], undefined);

    expect(kept).toHaveLength(4);
    expect(testRun.skipSharding).not.toHaveBeenCalled();
    expect(testRun.exclude).not.toHaveBeenCalled();
    expect(said).toEqual([expect.stringContaining("files start in the runner's own order; no times at ")]);
  });

  it.each(['--shuffle', '--shuffle=7'])('says no order under `%s`, which Playwright applies after this one', async (flag) => {
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'cli.js', 'test', flag]);

    await shard([{ name: 'chromium', files }], undefined);

    expect(said).toEqual([]);
  });

  it('turns Playwright\'s own split off and keeps each file, in every project, on one shard', async () => {
    const projects = [{ name: 'chromium', files }, { name: 'firefox', files }];

    const first = await shard(projects, 1);
    const second = await shard(projects, 2);

    expect(first.testRun.skipSharding).toHaveBeenCalledTimes(1);
    expect(second.testRun.skipSharding).toHaveBeenCalledTimes(1);
    expect([...first.kept, ...second.kept].sort()).toEqual(projects.flatMap((project) => files.map((file) => `${project.name}:${file}`)).sort());
    const fileOf = (kept: readonly string[]) => new Set(kept.map((one) => one.split(':')[1]));
    expect([...fileOf(first.kept)].filter((file) => fileOf(second.kept).has(file))).toEqual([]);
    for (const part of [first.kept, second.kept]) {
      for (const file of fileOf(part)) expect(part).toEqual(expect.arrayContaining([`chromium:${file}`, `firefox:${file}`]));
    }
    expect(said[0]).toMatch(/^variance-authority: shard 1\/2 by file count: 2 of 4 files; no times at .*\n$/);
    expect(said[2]).toMatch(/^variance-authority: shard 2\/2 by file count: 2 of 4 files; /);
  });

  it('counts the copies `repeatEach` makes of a file as that one file, and keeps them on one shard', async () => {
    // Playwright hands a repeated file in as one file suite per repeat, each at the same path.
    const projects = [{ name: 'chromium', files: [...files, ...files] }];

    const first = await shard(projects, 1);
    const second = await shard(projects, 2);

    expect(first.kept).toHaveLength(4);
    expect(second.kept).toHaveLength(4);
    for (const part of [first.kept, second.kept]) {
      for (const file of new Set(part)) expect(part.filter((one) => one === file)).toHaveLength(2);
    }
    expect(said[0]).toMatch(/^variance-authority: shard 1\/2 by file count: 2 of 4 files; /);
  });

  it('never excludes from a setup project, and does not place its files', async () => {
    const projects = [
      { name: 'setup', files: ['tests/auth.setup.ts'] },
      { name: 'chromium', files, dependencies: ['setup'] },
    ];

    const first = await shard(projects, 1);
    const second = await shard(projects, 2);

    expect(first.kept).toContain('setup:tests/auth.setup.ts');
    expect(second.kept).toContain('setup:tests/auth.setup.ts');
    expect(said[0]).toContain('of 4 files');
  });

  // One file in each pass: placed alone, shard 1 takes both and shard 2 runs nothing. The passes also drop a helper,
  // a setup project's spec, one the project ignores and one no pass runs, and none of them is placed.
  describe('a shard that runs near specs in one pass and far ones in the next', () => {
    const found = ['setup/login.spec.ts', 'tests/far.spec.ts', 'tests/helper.ts', 'tests/legacy/old.spec.ts', 'tests/near.spec.ts', 'tests/skipped.spec.ts'];
    const runs = async (current: number, placing?: SuiteSelection['placing']) => [
      await pass(found, ['tests/near.spec.ts'], current, placing),
      await pass(found, ['tests/far.spec.ts'], current, placing),
    ];

    it('places the files of both as one when the run named its passes', async () => {
      const placing = { skip: new Set(['tests/skipped.spec.ts']) };

      expect(await runs(1, placing)).toEqual([[], ['chromium:tests/far.spec.ts']]);
      expect(await runs(2, placing)).toEqual([['chromium:tests/near.spec.ts'], []]);
      expect(said.filter((line) => line.includes('shard 1/2'))).toEqual(Array(2).fill(expect.stringContaining('by file count: 1 of 2 files')));
    });

    it('places each pass alone when it did not', async () => {
      expect(await runs(1)).toEqual([['chromium:tests/near.spec.ts'], ['chromium:tests/far.spec.ts']]);
      expect(await runs(2)).toEqual([[], []]);
    });
  });

  it('excludes a project whole when none of its files are this shard\'s', async () => {
    const projects = [{ name: 'chromium', files }, { name: 'mobile', files: ['tests/a.spec.ts'] }];

    const parts = await Promise.all([1, 2].map(async (current) => shard(projects, current)));
    const without = parts.find((part) => !part.kept.includes('mobile:tests/a.spec.ts'))!;

    expect([...without.excluded].some((target) => (target as Suite).type === 'project')).toBe(true);
  });

  it('leaves out a setup project no kept file needs, and keeps the setup it shares with one that runs', async () => {
    selectFiles(root, () => Promise.reject(new Error('the selection is set here')));
    fileSelection()!.selection = { whole: new Set(), skip: new Set(['seed.ts', 'admin.ts', 'login.ts']), notes: [] };
    const projects = [
      { name: 'seed', files: ['seed.ts'] },
      { name: 'admin', files: ['admin.ts'], dependencies: ['seed'] },
      { name: 'login', files: ['login.ts'], dependencies: ['seed'] },
      { name: 'chromium', files: ['tests/a.spec.ts'], dependencies: ['login'] },
    ];

    const { kept } = await shard(projects, undefined);

    expect(kept).toEqual(['seed:seed.ts', 'login:login.ts', 'chromium:tests/a.spec.ts']);
    expect(fileSelection()!.dropped).toEqual(new Set(['admin.ts']));
  });

  it('reads the reporters a command line names, which replace the configuration\'s', () => {
    expect(reporterArgument(['node', 'cli.js', 'test', '--reporter', 'dot,list'])).toEqual(['dot', 'list']);
    expect(reporterArgument(['node', 'cli.js', 'test', '--reporter=dot'])).toEqual(['dot']);
    expect(reporterArgument(['node', 'cli.js', 'test'])).toBeUndefined();
  });

  it('reads the Playwright installed beside this package when the configuration\'s package resolves none', async () => {
    await writeFile(resolve(root, 'package.json'), '{}');
    const beside = (createRequire(import.meta.url)('@playwright/test/package.json') as { version: string }).version;

    expect(installedPlaywright(root)).toBe(beside);
  });
});
