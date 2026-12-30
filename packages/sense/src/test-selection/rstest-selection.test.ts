import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { writeFetchedMainline } from './mainline-layer.js';
import { rootSelection, selectingPlugin, selectionPlugins } from './rstest-selection.js';

const handed = { selection: async () => ({ skip: new Set<string>() }) } as never;

function plugins(argv: string[], env: NodeJS.ProcessEnv = {}) {
  const said: string[] = [];
  const found = selectionPlugins(handed, '/checkout/coverage.bin', '/checkout', '/checkout', {
    argv: ['node', 'rstest', ...argv],
    env,
    say: (line) => said.push(line),
  });
  return { found, said };
}

describe('the Rstest selection', () => {
  it('selects under `rstest run`', () => {
    expect(plugins(['run']).found).toHaveLength(1);
  });

  it.each([[['watch']], [['-w']], [['--watch']], [['alpha', '--watch']], [['--config=rstest.config.mjs', 'watch']], [['-c', 'rstest.config.mjs', 'watch']], [['-w=true']], [['-uw']]])(
    'does not select under watch mode, %j, and says so',
    (argv) => {
      expect(plugins(argv)).toEqual({ found: [], said: ['variance-authority: watch mode does not select'] });
    },
  );

  it('refuses `VARIANCE_AUTHORITY_GRAIN=case` when the configuration loads, not when Rstest plans', () => {
    expect(() => plugins(['run'], { VARIANCE_AUTHORITY_GRAIN: 'case' })).toThrow(/GRAIN=case is not kept under Rstest/);
  });

  // Each shard would read the change for itself, and two reads can differ, so a selected file could run in none.
  it('refuses a shard that selects with no reading handed to it, when the configuration loads', () => {
    const selecting = (argv: string[], env: NodeJS.ProcessEnv, options: Parameters<typeof selectionPlugins>[0] = {}) => () =>
      selectionPlugins(options, '/checkout/coverage.bin', '/checkout', '/checkout', { argv: ['node', 'rstest', 'run', ...argv], env, say: () => {} });
    const since = { VARIANCE_AUTHORITY_SINCE: 'main' };

    expect(selecting(['--shard', '1/2'], since)).toThrow(/VARIANCE_AUTHORITY_READING.*variance shards .*--hand/);
    expect(selecting(['--shard=1/2'], { ...since, VARIANCE_AUTHORITY_READING: '/plan/reading.json' })).not.toThrow();
    expect(selecting(['--shard=1/2'], since, handed)).not.toThrow();
    expect(selecting([], since)).not.toThrow();
    expect(selecting(['--shard=1/2'], {})).not.toThrow();
  });

  // Without it a later pass runs again every file the record could not place, which its first pass already ran.
  it.each([
    ['the record it was handed, in a shard', ['--shard=1/2'], 'true'],
    ['its own record, in a run that is no shard', [], 'false'],
  ])('reads %s', async (_, argv, beneath) => {
    const root = mkdtempSync(join(tmpdir(), 'variance-authority-rstest-handed-'));
    try {
      const cache = join(root, 'cache');
      vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
      await writeFetchedMainline(cache, 'unit', { mainline: 'main', commit: 'a'.repeat(40), fetched: new Date().toISOString(), handed: true });
      const cli = join(root, 'node_modules', '@variance-authority', 'cli');
      mkdirSync(cli, { recursive: true });
      writeFileSync(join(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
      writeFileSync(join(cli, 'index.js'), 'export async function selectSuite({ beneath }) { throw new Error(`beneath: ${beneath ?? false}`); }');
      const [plugin] = selectionPlugins({ suite: 'unit' }, join(cache, 'suites', 'unit', 'coverage.bin'), root, root, {
        argv: ['node', 'rstest', 'run', ...argv], env: { VARIANCE_AUTHORITY_SINCE: 'main', VARIANCE_AUTHORITY_READING: '/plan/reading.json' },
      });
      let modify: ((config: never) => Promise<void>) | undefined;
      plugin!.setup({ useExposed: () => ({ modifyRstestConfig: (callback) => void (modify = callback as never) }) });

      await expect(modify!({} as never)).rejects.toThrow(`beneath: ${beneath}`);
    } finally {
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('adds nothing to a `projects` root under watch mode, and says nothing there', () => {
    expect(rootSelection(handed, '/checkout/coverage.bin', '/checkout', '/checkout', { argv: ['node', 'rstest', 'watch'], env: {} })).toEqual({});
  });
});

describe('the configuration a selection hands Rstest', () => {
  const root = mkdtempSync(join(tmpdir(), 'variance-authority-rstest-planned-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'test'));
  for (const file of ['alpha', 'beta']) writeFileSync(join(root, 'test', `${file}.test.ts`), '');
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'src', 'inline.ts'), 'if (import.meta.rstest) {}');
  writeFileSync(join(root, 'src', 'plain.ts'), '');

  /** The configuration Rstest plans with once the plugin has run on `include` under `at`, skipping `skip`, under `argv`. */
  async function planned(include: string[], skip: string[], argv: string[] = [], at = root, more: { includeSource?: string[]; cases?: Set<string>; leftFilesOut?: () => void } = {}) {
    const config = { root: at, include, includeSource: more.includeSource, exclude: { patterns: [] as string[] } } as {
      root: string;
      include: string[];
      exclude: { patterns: string[] };
      passWithNoTests?: boolean;
    };
    let modify: ((config: never) => Promise<void>) | undefined;
    const selection = async () => ({ whole: new Set(['test/alpha.test.ts', 'test/beta.test.ts']), skip: new Set(skip), notes: [], ...(more.cases === undefined ? {} : { cases: more.cases }) });
    selectingPlugin(selection, at, ['node', 'rstest', 'run', ...argv], more.leftFilesOut).setup({
      useExposed: () => ({ modifyRstestConfig: (callback) => void (modify = callback as never) }),
    });
    await modify!(config as never);
    return config;
  }

  it('leaves a file with no test failing when the selection keeps every file', async () => {
    expect((await planned(['test/*.test.ts'], [])).passWithNoTests).toBeUndefined();
  });

  it('leaves a file with no test failing when the selection skips some and the command line narrows nothing', async () => {
    expect((await planned(['test/*.test.ts'], ['test/beta.test.ts'])).passWithNoTests).toBeUndefined();
  });

  it.each([[['beta']], [['--shard=2/2']], [['--shard', '2/2']]])(
    'passes a run %j narrows to files the selection may all have skipped',
    async (argv) => {
      expect((await planned(['test/*.test.ts'], ['test/beta.test.ts'], argv)).passWithNoTests).toBe(true);
    },
  );

  it.each([[[], false], [['test/beta.test.ts'], true]])(
    'tells the run it left a file of the suite out when it skips %j: %s',
    async (skip, told) => {
      let said = false;
      await planned(['test/*.test.ts'], skip, [], root, { leftFilesOut: () => void (said = true) });

      expect(said).toBe(told);
    },
  );

  it('takes a skipped entry that names no file on disk out of `include`, which `exclude` does not reach', async () => {
    const config = await planned(['test/*.test.ts', 'virtual/v.test.ts'], ['virtual/v.test.ts']);

    expect(config.include).toEqual(['test/*.test.ts']);
  });

  it('resolves a `<rootDir>` entry under a root with a drive letter as Rstest does on Windows', async () => {
    const config = await planned(['C:/checkout/virtual/v.test.ts'], ['virtual/v.test.ts'], [], 'C:/checkout');

    expect(config).toMatchObject({ include: [], passWithNoTests: true });
  });

  it('counts a source file holding in-source tests as Rstest plans it, and leaves out the one holding none', async () => {
    const config = await planned(['test/*.test.ts'], ['src/inline.ts'], [], root, { includeSource: ['src/*.ts'] });

    expect(config.exclude.patterns).toHaveLength(1);
    expect(config.exclude.patterns[0]).toContain('inline.ts');
  });

  it('refuses a selection that names cases when Rstest plans, since a kept file runs whole', async () => {
    await expect(planned(['test/*.test.ts'], [], [], root, { cases: new Set(['test/alpha.test.ts > one']) })).rejects.toThrow(/GRAIN=case is not kept under Rstest/);
  });
});
