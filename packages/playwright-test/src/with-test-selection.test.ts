/**
 * The wrapper's one job: the two halves cannot be given different answers.
 */

import { mkdtempSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { relative, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SELECTION_SETUP, SkippedFiles, fileSelection } from './file-selection.js';
import readSelection from './selection-setup.js';
import { SELECTION_REPORTER, selectingFiles, withTestSelection } from './with-test-selection.js';

/** A package at `at` that installed Playwright `version`. */
async function installing(at: string, version: string): Promise<void> {
  const installed = resolve(at, 'node_modules/@playwright/test');
  await mkdir(installed, { recursive: true });
  await writeFile(resolve(installed, 'package.json'), JSON.stringify({ name: '@playwright/test', version }));
  await writeFile(resolve(at, 'package.json'), '{}');
}

// The wrapper writes these on a Playwright that reads no `babelPlugins`.
beforeEach(() => {
  vi.stubEnv('PW_TEST_SOURCE_TRANSFORM', undefined);
  vi.stubEnv('PW_TEST_SOURCE_TRANSFORM_SCOPE', undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('a configuration that records what it ran', () => {
  it('gives the workers and the fold the same values', () => {
    const wrapped = withTestSelection({}, { label: 'app', root: '/repo' });

    expect(wrapped.use).toMatchObject({ varianceExecution: { label: 'app', root: '/repo' } });
    expect(wrapped.reporter).toContainEqual([SELECTION_REPORTER, { label: 'app', root: '/repo' }]);
  });

  it('records under every project, because a project is another run of the same specs', () => {
    const wrapped = withTestSelection(
      { projects: [{ name: 'chromium' }, { name: 'webkit', use: { headless: false } }] },
      { label: 'app' },
    );

    expect(wrapped.projects).toEqual([
      { name: 'chromium', use: { varianceExecution: { label: 'app' } } },
      { name: 'webkit', use: { headless: false, varianceExecution: { label: 'app' } } },
    ]);
  });

  it('folds once, from the top, because Playwright ignores a project’s reporters', () => {
    const wrapped = withTestSelection({ projects: [{ name: 'chromium' }] });

    expect(wrapped.projects?.[0]).not.toHaveProperty('reporter');
    expect(wrapped.reporter).toHaveLength(2);
  });

  it('keeps the reporters the configuration already had, in their order', () => {
    const wrapped = withTestSelection({ reporter: [['list'], ['html', { open: 'never' }]] });

    expect(wrapped.reporter).toEqual([
      ['list'],
      ['html', { open: 'never' }],
      [SELECTION_REPORTER, {}],
    ]);
  });

  it('names Playwright’s own default reporter rather than replacing it, dot on CI and list elsewhere', () => {
    // A `reporter` array of one entry is the whole of a run's reporting, so a
    // configuration that had none and is handed one has quietly lost its
    // output — which is the wrapper being noticed for the wrong reason.
    // Each entry a tuple: Playwright refuses an array `reporter` holding a bare name.
    vi.stubEnv('CI', 'true');
    expect(withTestSelection({}).reporter).toEqual([['dot'], [SELECTION_REPORTER, {}]]);
    vi.stubEnv('CI', undefined);
    expect(withTestSelection({}).reporter).toEqual([['list'], [SELECTION_REPORTER, {}]]);
  });

  it('takes a reporter spelled as one name, as the tuple an array of reporters holds', () => {
    expect(withTestSelection({ reporter: 'dot' }).reporter).toEqual([
      ['dot'],
      [SELECTION_REPORTER, {}],
    ]);
  });

  it('passes an array of reporters through as it was, for Playwright to judge', () => {
    // A bare name inside an array is outside the type and Playwright refuses it; the wrapper does not repair it.
    const own = ['dot', ['html', { open: 'never' }]] as unknown as ReadonlyArray<readonly [string, unknown?]>;

    expect(withTestSelection({ reporter: own }).reporter).toEqual(['dot', ['html', { open: 'never' }], [SELECTION_REPORTER, {}]]);
  });
});

describe('a configuration whose specs are cut statement by statement', () => {
  // Beside the wrapper, which is where Playwright `require`s it from.
  const PLUGIN = expect.stringMatching(/^\/.*\/cadence-babel\.cjs$/u);
  const projects: string[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(projects.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  /** Run from a project that installed Playwright `version`. */
  async function on(version: string): Promise<void> {
    const project = await mkdtemp(resolve(tmpdir(), 'variance-playwright-project-'));
    projects.push(project);
    await installing(project, version);
    vi.spyOn(process, 'cwd').mockReturnValue(project);
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'playwright', 'test']);
  }

  it('compiles every spec with the cadence plugin by default', async () => {
    await on('1.62.1');

    expect(withTestSelection({})['@playwright/test']).toEqual({ babelPlugins: [[PLUGIN]] });
    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toBeUndefined();
  });

  it('keeps the plugins the configuration already had, ahead of the cut', async () => {
    await on('1.62.1');
    const wrapped = withTestSelection({ '@playwright/test': { babelPlugins: [['/repo/own.cjs', { on: true }]], other: 1 } });

    expect(wrapped['@playwright/test']).toEqual({ babelPlugins: [['/repo/own.cjs', { on: true }], [PLUGIN]], other: 1 });
  });

  it('hands the plugin to the transform a Playwright that no longer reads `babelPlugins` keeps', async () => {
    await on('1.63.0');
    const wrapped = withTestSelection({});

    expect(wrapped).not.toHaveProperty('@playwright/test');
    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toEqual(PLUGIN);
    expect(process.env['PW_TEST_SOURCE_TRANSFORM_SCOPE']).toBe('/');
  });

  it('takes the configuration route in a worker of a main process that took it, whatever Playwright the worker finds', async () => {
    await on('1.64.1');
    vi.stubEnv('TEST_WORKER_INDEX', '0');

    expect(withTestSelection({})['@playwright/test']).toEqual({ babelPlugins: [[PLUGIN]] });
    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toBeUndefined();
  });

  it('adds no `babelPlugins` in a worker of a main process that took the environment', async () => {
    await on('1.64.1');
    withTestSelection({});
    await on('1.62.1');
    vi.stubEnv('TEST_WORKER_INDEX', '0');

    expect(withTestSelection({})).not.toHaveProperty('@playwright/test');
  });

  it('leaves the plugins of a configuration on such a Playwright as they were', async () => {
    await on('2.0.0');
    const compile = { babelPlugins: [['/repo/own.cjs']] };

    expect(withTestSelection({ '@playwright/test': compile })['@playwright/test']).toBe(compile);
    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toEqual(PLUGIN);
  });

  it('leaves the cut it requires untranspiled, beside what the configuration already left', () => {
    // Linked into a workspace, sense resolves outside `node_modules`, and
    // Playwright's transpiler would load its ES modules as CommonJS.
    const SENSE = expect.stringMatching(/^\*\*\/.*\/sense\/dist\/\*\*$/u);

    expect(withTestSelection({}).build).toEqual({ external: [SENSE] });
    expect(withTestSelection({ build: { external: ['**/*bundle.js'], other: 1 } }).build).toEqual({
      external: ['**/*bundle.js', SENSE],
      other: 1,
    });
  });

  it('compiles the specs as they were when cadence is off', async () => {
    await on('1.64.1');
    const config = { '@playwright/test': { babelPlugins: [['/repo/own.cjs']] }, build: { external: ['**/*bundle.js'] } };

    expect(withTestSelection({}, { cadence: false })).not.toHaveProperty('@playwright/test');
    expect(withTestSelection({}, { cadence: false })).not.toHaveProperty('build');
    expect(withTestSelection(config, { cadence: false })['@playwright/test']).toBe(config['@playwright/test']);
    expect(withTestSelection(config, { cadence: false }).build).toBe(config.build);
    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toBeUndefined();
  });

  it('takes the transform back when a later configuration turns cadence off', async () => {
    await on('1.64.1');
    withTestSelection({});
    withTestSelection({}, { cadence: false });

    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toBeUndefined();
    expect(process.env['PW_TEST_SOURCE_TRANSFORM_SCOPE']).toBeUndefined();
  });

  it('gives the transform back to a later configuration that turns cadence on', async () => {
    await on('1.64.1');
    withTestSelection({}, { cadence: false });
    withTestSelection({});

    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toEqual(PLUGIN);
  });

  it('leaves what a worker inherited, which the next configuration there reads', async () => {
    await on('1.64.1');
    withTestSelection({});
    vi.stubEnv('TEST_WORKER_INDEX', '0');
    withTestSelection({}, { cadence: false });

    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toEqual(PLUGIN);
    expect(withTestSelection({})).not.toHaveProperty('@playwright/test');
  });

  it("leaves a transform of the project's own when cadence is off", async () => {
    await on('1.64.1');
    vi.stubEnv('PW_TEST_SOURCE_TRANSFORM', '/repo/own.cjs');
    vi.stubEnv('PW_TEST_SOURCE_TRANSFORM_SCOPE', '/repo');
    withTestSelection({}, { cadence: false });

    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toBe('/repo/own.cjs');
    expect(process.env['PW_TEST_SOURCE_TRANSFORM_SCOPE']).toBe('/repo');
  });

  it("refuses a transform of the project's own, which the one variable cannot hold beside the cut", async () => {
    await on('1.64.1');
    vi.stubEnv('PW_TEST_SOURCE_TRANSFORM', '/repo/own.cjs');
    vi.stubEnv('PW_TEST_SOURCE_TRANSFORM_SCOPE', '/repo');

    expect(() => withTestSelection({})).toThrow(/PW_TEST_SOURCE_TRANSFORM.*\/repo\/own\.cjs.*cadence: false/u);
    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toBe('/repo/own.cjs');
    expect(process.env['PW_TEST_SOURCE_TRANSFORM_SCOPE']).toBe('/repo');
  });

  it("takes no issue with a transform of the project's own on a Playwright that reads `babelPlugins`", async () => {
    await on('1.62.1');
    vi.stubEnv('PW_TEST_SOURCE_TRANSFORM', '/repo/own.cjs');

    expect(withTestSelection({})['@playwright/test']).toEqual({ babelPlugins: [[PLUGIN]] });
    expect(process.env['PW_TEST_SOURCE_TRANSFORM']).toBe('/repo/own.cjs');
  });
});

describe('a configuration evaluated for a shard', () => {
  const projects: string[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(projects.splice(0).map((path) => rm(path, { recursive: true, force: true })));
  });

  /**
   * Evaluate the wrapper as `playwright test <argv>` would, from a project that
   * installed Playwright `version`, and whose `app` package installed `app`'s.
   */
  async function evaluated(version: string, argv: readonly string[], config: Record<string, unknown> = {}, app?: string) {
    const project = await mkdtemp(resolve(tmpdir(), 'variance-playwright-project-'));
    projects.push(project);
    await installing(project, version);
    if (app !== undefined) {
      await installing(resolve(project, 'app'), app);
      await writeFile(resolve(project, 'app/playwright.config.ts'), 'export default {};');
    }
    vi.spyOn(process, 'cwd').mockReturnValue(project);
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'playwright', 'test', ...argv]);
    return () => withTestSelection(config);
  }

  const refusal =
    'variance-authority: refusing shard 1/2: Playwright 1.55.0 would split it test by test, so a file could run in two shards; ' +
    'placing whole files needs Playwright 1.62 or newer';

  it('refuses a --shard the project\'s own Playwright would split test by test, before anything starts', async () => {
    expect(await evaluated('1.55.0', ['--shard', '1/2'])).toThrow(refusal);
    expect(await evaluated('1.55.0', ['--shard=1/2'])).toThrow(refusal);
  });

  it('refuses a shard the configuration sets, under the same Playwright', async () => {
    expect(await evaluated('1.55.0', [], { shard: { current: 1, total: 2 } })).toThrow(refusal);
  });

  it('runs an older Playwright that asked for no shard, and a shard Playwright can place, as before', async () => {
    expect(await evaluated('1.55.0', ['--grep', 'shard'])).not.toThrow();
    expect(await evaluated('1.62.1', ['--shard', '1/2'])).not.toThrow();
  });

  it('refuses a shard whose --reporter replaces the reporter that places it, and keeps one that names it', async () => {
    expect(await evaluated('1.62.1', ['--shard', '1/2', '--reporter=dot'])).toThrow(
      'variance-authority: refusing shard 1/2: --reporter dot replaces the configuration\'s reporters, ' +
        `so ${SELECTION_REPORTER}, which places the shard by whole files, would not run; name it in --reporter too`,
    );
    expect(await evaluated('1.62.1', ['--shard', '1/2', '--reporter', `dot,${SELECTION_REPORTER}`])).not.toThrow();
    expect(await evaluated('1.62.1', ['--reporter', 'dot'])).not.toThrow();
  });

  it('reads the Playwright the configuration\'s own package installed, not the one at the cwd', async () => {
    expect(await evaluated('1.62.1', ['-c', 'app/playwright.config.ts', '--shard', '1/2'], {}, '1.55.0')).toThrow(refusal);
    expect(await evaluated('1.62.1', ['--config=app', '--shard', '1/2'], {}, '1.55.0')).toThrow(refusal);
    expect(await evaluated('1.55.0', ['--config', 'app', '--shard', '1/2'], {}, '1.62.1')).not.toThrow();
  });

  it('keeps a --reporter that names the selection reporter by its path, as Playwright resolves it from the cwd', async () => {
    const reporter = createRequire(import.meta.url).resolve(SELECTION_REPORTER);
    expect(await evaluated('1.62.1', ['--shard', '1/2', '--reporter', `dot,${reporter}`])).not.toThrow();
    const project = await evaluated('1.62.1', []);
    const from = process.cwd();
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'playwright', 'test', '--shard', '1/2', `--reporter=./${relative(from, reporter)}`]);
    expect(project).not.toThrow();
  });
});

describe('a shard that selects from the environment', () => {
  const shard = { current: 1, total: 2 };
  const handedSelection = async () => ({ whole: new Set<string>(), skip: new Set<string>(), notes: [] });
  // Playwright hands a global setup the configuration it resolved, whose shard is the command line's or the project's own.
  // Rooted in a directory that is no checkout, so a run let through reads nothing of this one.
  const setup = async (resolved: { shard: typeof shard | null }, env: NodeJS.ProcessEnv, handed?: Parameters<typeof selectingFiles>[2]) => {
    selectingFiles({}, { root: mkdtempSync(resolve(tmpdir(), 'va-unhanded-')) }, handed, { argv: ['node', 'playwright', 'test'], env, say: () => {} });
    await readSelection(resolved);
  };
  const since = { VARIANCE_AUTHORITY_SINCE: 'main' };
  const refusal = /VARIANCE_AUTHORITY_READING.*variance shards .*--hand/u;

  // Each shard would read the change for itself, and two reads can differ, so a selected file could run in none.
  it('is refused with no reading handed to it, whatever set the shard', async () => {
    await expect(setup({ shard }, since)).rejects.toThrow(refusal);
  });

  it('is kept with a selection handed to it', async () => {
    await expect(setup({ shard }, since, handedSelection)).resolves.toBeUndefined();
  });

  it('is kept with a reading handed to it, and so is a run with no shard', async () => {
    // Neither names a record, so each goes on to its own read, whose outcome is not the refusal.
    const outcome = (resolved: { shard: typeof shard | null }, env: NodeJS.ProcessEnv) =>
      setup(resolved, env).then(() => 'read', (error: Error) => error.message);
    expect(await outcome({ shard }, { ...since, VARIANCE_AUTHORITY_READING: '/plan/reading.json' })).not.toMatch(refusal);
    expect(await outcome({ shard: null }, since)).not.toMatch(refusal);
  });
});

describe('a configuration handed a selection', () => {
  const selection = async () => ({ whole: new Set<string>(), skip: new Set<string>(), notes: [] });
  const asked = (argv: readonly string[], env: NodeJS.ProcessEnv = {}, config = {}) => {
    const said: string[] = [];
    const drop = selectingFiles(config, { suite: 'chromium' }, selection, { argv, env, say: (line) => said.push(line) });
    return { drop, said };
  };
  const testing = () => vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'playwright', 'test']);
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('drops what it skips in the main process of a playwright test', () => {
    expect(asked(['node', 'playwright', 'test']).drop).toBeInstanceOf(SkippedFiles);
    expect(fileSelection()?.dropped).toEqual(new Set());
  });

  it('selects nothing in a worker, or in a command that collects no files', () => {
    expect(asked(['node', 'playwright', 'test'], { TEST_WORKER_INDEX: '0' }).drop).toBeUndefined();
    expect(asked(['node', 'playwright', 'show-report']).drop).toBeUndefined();
    expect(asked(['node', 'playwright', 'merge-reports']).drop).toBeUndefined();
  });

  it('says watch mode and --list do not select, and selects nothing there', () => {
    expect(asked(['node', 'playwright', 'test', '--ui'])).toEqual({ drop: undefined, said: ['variance-authority: watch mode does not select'] });
    expect(asked(['node', 'playwright', 'test', '--ui-port=0']).said).toEqual(['variance-authority: watch mode does not select']);
    expect(asked(['node', 'playwright', 'test'], { PWTEST_WATCH: '1' }).said).toEqual(['variance-authority: watch mode does not select']);
    const list = asked(['node', 'playwright', 'test', '--list']);
    expect(list.drop).toBeUndefined();
    expect(list.said).toEqual([expect.stringContaining('--list runs no global setup')]);
  });

  it('reads the selection in a global setup ahead of the configuration\'s own, and drops by testIgnore after its own', () => {
    testing();
    const wrapped = withTestSelection({ globalSetup: './setup.ts', testIgnore: '**/skip/**' }, { selection, suite: 'chromium' }) as {
      globalSetup?: unknown;
      testIgnore?: unknown;
    };

    expect(wrapped.globalSetup).toEqual([SELECTION_SETUP, './setup.ts']);
    expect(wrapped.testIgnore).toEqual(['**/skip/**', expect.any(SkippedFiles)]);
  });

  it('adds the drop to a project with its own testIgnore, which replaces the top level\'s', () => {
    testing();
    const wrapped = withTestSelection(
      { projects: [{ name: 'chromium', testIgnore: /legacy/u }, { name: 'webkit' }] },
      { selection, suite: 'chromium' },
    ) as { projects: ReadonlyArray<{ testIgnore?: unknown }> };

    expect(wrapped.projects[0]!.testIgnore).toEqual([/legacy/u, expect.any(SkippedFiles)]);
    expect(wrapped.projects[1]).not.toHaveProperty('testIgnore');
  });

  it('lets a setup or teardown project keep its files, whichever level its own patterns come from', async () => {
    testing();
    const { projects } = withTestSelection(
      {
        testIgnore: '**/skip/**',
        projects: [{ name: 'login', teardown: 'out' }, { name: 'out', testIgnore: /legacy/u }, { name: 'main', testIgnore: /old/u, dependencies: ['login'] }],
      },
      { selection, suite: 'chromium' },
    ) as { projects: ReadonlyArray<{ testIgnore: readonly (string | RegExp)[] }> };
    fileSelection()!.selection = { ...(await selection()), only: new Set() };
    const drops = projects.map(({ testIgnore }) => (testIgnore.at(-1) as RegExp).test(resolve('tests/skipped.ts')));

    expect(projects.map(({ testIgnore }) => testIgnore[0])).toEqual(['**/skip/**', /legacy/u, /old/u]);
    expect(drops).toEqual([false, false, true]);
  });

  it('selects a setup project as any other under --no-deps, which runs none for another', () => {
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'playwright', 'test', '--no-deps']);
    const wrapped = withTestSelection(
      { projects: [{ name: 'login' }, { name: 'main', dependencies: ['login'] }] },
      { selection, suite: 'chromium' },
    ) as { projects: ReadonlyArray<object> };

    expect(wrapped.projects[0]).not.toHaveProperty('testIgnore');
  });

  it('selects once when a configuration is wrapped twice', () => {
    testing();
    const twice = withTestSelection(withTestSelection({}, { selection, suite: 'chromium' }), { selection, suite: 'chromium' }) as {
      globalSetup?: unknown[];
      testIgnore?: unknown[];
    };

    expect(twice.globalSetup).toEqual([SELECTION_SETUP]);
    expect(twice.testIgnore).toHaveLength(1);
  });

  it('changes nothing when no selection is asked for', () => {
    testing();
    const wrapped = withTestSelection({}, {});

    expect(wrapped).not.toHaveProperty('globalSetup');
    expect(wrapped).not.toHaveProperty('testIgnore');
  });
});
