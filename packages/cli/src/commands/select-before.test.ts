import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { kept } from '@variance-authority/sense/suites';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { selectOutput, selectSuite } from './select-command.js';
import { indexOutput } from './index-command.js';
import { suiteIgnore } from './select-before.js';

/**
 * `variance select` over a diff that moved what a suite rests on.
 *
 * The runner config, the setup it loads and the packages those import run
 * before any test does, and no test's recording holds a line of them. Declared
 * as the suite's `before`, or the repository's, each is walked forward, and a
 * change anywhere in that closure runs the whole suite. Undeclared, nothing
 * says the suite rests on it, and the record answers as it would for any file.
 */
/** The `ignore` list `variance run` reads: the named suite's, or the only one declared. */
describe('the ignore list of the suite a run is for', () => {
  const configured = (suites: object): string => {
    const root = mkdtempSync(join(tmpdir(), 'va-suite-ignore-'));
    writeFileSync(join(root, 'variance.config.json'), JSON.stringify({ suites }));
    return root;
  };

  it("is the named suite's, not another suite's", async () => {
    const root = configured({ unit: { kind: 'unit', ignore: ['**/*.css'] }, stories: { kind: 'visual' } });

    expect(await suiteIgnore(root, 'unit')).toEqual(['**/*.css']);
    expect(await suiteIgnore(root, 'stories')).toBeUndefined();
  });

  it("is the only declared suite's when none is named", async () => {
    expect(await suiteIgnore(configured({ unit: { kind: 'unit', ignore: ['**/*.png'] } }), undefined)).toEqual(['**/*.png']);
  });

  it('is nothing when several suites are declared and none is named', async () => {
    const root = configured({ unit: { kind: 'unit', ignore: ['**/*.css'] }, stories: { kind: 'visual' } });

    expect(await suiteIgnore(root, undefined)).toBeUndefined();
  });
});

describe('a diff that moved what the suite rests on', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-before-cache-')));
  });

  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  it('runs every test when the declared setup changed', async () => {
    const root = await recorded({ suites: { unit: { kind: 'unit', before: ['vitest.config.ts', 'test/setup.ts'] } } });

    write(root, 'test/setup.ts', "import 'left-pad';\nexport const ready = 2;\n");
    const said = await select(root);

    expect(said.out).toBe('');
    expect(said.err).toContain('skipping nothing');
    expect(said.err).toContain('the suite unit rests on test/setup.ts before any test imports it');
  });

  it('replays a before edit cut by a budget without widening to unedited tests, and runs every test without one', async () => {
    const root = await recorded({ suites: { unit: { kind: 'unit', before: ['test/setup.ts'] } } });
    const added = 'test/new.test.ts';
    write(root, 'test/setup.ts', 'export const ready = 2;\n');
    write(root, added, "it('runs', () => {});\n");
    execFileSync('git', ['add', added], { cwd: root });
    await indexOutput({ cwd: root });
    const collected = ['test/alpha.test.ts', 'test/beta.test.ts', added];
    const reading = join(root, 'before.json');
    const request = { root, suite: 'unit', collected, budget: 1 };
    const fresh = await selectSuite({ ...request, hand: reading });
    expect(fresh.reading.ground).toBe('before');
    expect(kept(fresh, collected)).toEqual([added]);
    expect(kept(await selectSuite({ ...request, reading }), collected)).toEqual([added]);
    expect(kept(await selectSuite({ root, suite: 'unit', collected, reading }), collected)).toEqual(collected);
  });

  it('runs every test when a package the setup imports was bumped', async () => {
    const root = await recorded({ suites: { unit: { kind: 'unit', before: ['vitest.config.ts', 'test/setup.ts'] } } });

    write(root, 'package-lock.json', npmLock('1.4.0'));
    const said = await select(root);

    expect(said.out).toBe('');
    // Beyond reach reads the bump as the setup that imports it.
    expect(said.err).toContain('the suite unit rests on test/setup.ts before any test imports it');
  });

  it('runs every test when a file the repository declares for every suite changed', async () => {
    const root = await recorded({ before: ['.nvmrc', '.github/workflows'], suites: { unit: { kind: 'unit' } } });

    write(root, '.github/workflows/test.yml', 'on: [push, pull_request]\n');
    const said = await select(root);

    expect(said.out).toBe('');
    expect(said.err).toContain('rests on .github/workflows/test.yml');
  });

  it('runs every test when a file the declared setup names in `/// <depends>` changed', async () => {
    const setup = '/// <depends path="./seed.json" />\nexport const ready = 1;\n';
    const root = await recorded(
      { suites: { unit: { kind: 'unit', before: ['test/setup.ts'] } } },
      { 'test/setup.ts': setup, 'test/seed.json': '{ "seed": 1 }\n' },
    );

    write(root, 'test/seed.json', '{ "seed": 2 }\n');
    const said = await select(root);

    expect(said.out).toBe('');
    expect(said.err).toContain('the suite unit rests on test/seed.json before any test imports it');
  });

  it('runs every test when a manifest that moved changes how the declared setup loads', async () => {
    const root = await recorded({ suites: { unit: { kind: 'unit', before: ['vitest.config.ts', 'test/setup.ts'] } } });

    // No package was bumped and no line of the setup changed; the manifest
    // beside it changed how Node loads it.
    write(root, 'test/package.json', JSON.stringify({ name: 'fixture-test', type: 'module' }));
    const said = await select(root);

    expect(said.out).toBe('');
    expect(said.err).toContain('rests on test/setup.ts');
  });

  // A runner reads its setup files from a string in its config, which is not an
  // import, so the setup is before reach only when it is named beside the config.
  it('does not follow the setup files a declared config names as strings', async () => {
    const root = await recorded({ suites: { unit: { kind: 'unit', before: ['vitest.config.ts'] } } });

    write(root, 'test/setup.ts', "import 'left-pad';\nexport const ready = 2;\n");
    const said = await select(root);

    expect(said.out).toBe('test/alpha.test.ts\ntest/beta.test.ts\n');
    expect(said.err).not.toContain('rests on');
  });

  it('reads an undeclared setup like any other file, and says nothing is declared', async () => {
    const root = await recorded({ suites: { unit: { kind: 'unit' } } });

    write(root, 'test/setup.ts', "import 'left-pad';\nexport const ready = 2;\n");
    const said = await select(root);

    // No test entered the setup, and nothing says the suite rests on it.
    expect(said.out).toBe('test/alpha.test.ts\ntest/beta.test.ts\n');
    expect(said.err).toContain('the suite unit declares nothing before reach');
    expect(said.err).toContain('name them in `before` in variance.config.json');
  });

  it('narrows as before when the diff moved nothing the suite rests on', async () => {
    const root = await recorded({ suites: { unit: { kind: 'unit', before: ['vitest.config.ts'] } } });

    write(root, 'src/pad.ts', PAD.replace('padStart(4', 'padStart(5'));
    const said = await select(root);

    expect(said.out).toBe('test/alpha.test.ts\n');
    expect(said.err).not.toContain('rests on');
  });

  it('names under json the files that moved what the suite rests on', async () => {
    const root = await recorded({ suites: { unit: { kind: 'unit', before: ['vitest.config.ts', 'test/setup.ts'] } } });

    write(root, 'test/setup.ts', "import 'left-pad';\nexport const ready = 2;\n");
    const said = JSON.parse((await selectOutput({ cwd: root, format: 'json', suite: 'unit' })).out) as Record<string, unknown>;

    expect(said).toMatchObject({ ground: 'before', rests: ['test/setup.ts'], skip: [] });
  });

  it('says under json which changed region selected each test', async () => {
    const root = await recorded({ suites: { unit: { kind: 'unit', before: ['vitest.config.ts'] } } });

    write(root, 'src/pad.ts', PAD.replace('padStart(4', 'padStart(5'));
    const said = JSON.parse((await selectOutput({ cwd: root, format: 'json', suite: 'unit' })).out) as {
      readonly reasons: readonly { readonly kind: string; readonly file?: string; readonly name?: string }[];
      readonly selected: readonly { readonly test: string; readonly reasons: readonly number[] }[];
    };

    expect(said.selected.map(({ test }) => test)).toEqual(['test/beta.test.ts']);
    const named = said.selected[0]!.reasons.map((index) => said.reasons[index]);
    expect(named).toContainEqual(expect.objectContaining({ kind: 'region', file: 'src/pad.ts', name: 'pad' }));
  });
});

const PAD = ['export function pad(text: string): string {', "  return text.padStart(4, ' ');", '}', ''].join('\n');

const FILES: Readonly<Record<string, string>> = {
  'src/pad.ts': PAD,
  'vitest.config.ts': "export default { test: { setupFiles: ['./test/setup.ts'] } };\n",
  'test/setup.ts': "import 'left-pad';\nexport const ready = 1;\n",
  'test/package.json': JSON.stringify({ name: 'fixture-test', type: 'commonjs' }),
  'package.json': JSON.stringify({ name: 'fixture', dependencies: { 'left-pad': '^1.0.0' } }),
  '.nvmrc': '22\n',
};

/** A checkout with `config` at its root and `files` over the usual ones, its index built, and a record of two tests at its head. */
async function recorded(config: unknown, files: Readonly<Record<string, string>> = {}): Promise<string> {
  const root = mkdtempSync(join(tmpdir(), 'va-select-before-'));
  const git = (args: readonly string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git(['init', '--quiet', '--initial-branch', 'main']);
  git(['config', 'user.email', 'fixture@example.test']);
  git(['config', 'user.name', 'Fixture']);
  for (const [file, text] of Object.entries({ ...FILES, ...files })) write(root, file, text);
  write(root, 'package-lock.json', npmLock('1.3.0'));
  write(root, 'variance.config.json', JSON.stringify(config));
  git(['add', '-A']);
  git(['commit', '--quiet', '-m', 'the text these line numbers are coordinates in']);
  await writeTestCoverage(testCoverageFile(root, { suite: 'unit' }), snapshot(git(['rev-parse', 'HEAD'])));
  process.chdir(root);
  await indexOutput({ cwd: root });
  return root;
}

async function select(root: string) {
  return await selectOutput({ cwd: root, format: 'plain', suite: 'unit' });
}

function write(root: string, file: string, text: string): void {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}

function npmLock(version: string): string {
  return JSON.stringify({
    name: 'fixture',
    lockfileVersion: 3,
    packages: {
      '': { name: 'fixture', dependencies: { 'left-pad': '^1.0.0' } },
      'node_modules/left-pad': {
        version,
        resolved: `https://registry.npmjs.org/left-pad/-/left-pad-${version}.tgz`,
        integrity: `sha512-${version}==`,
      },
    },
  });
}

/** One module, entered by one of two tests; the setup is entered by none. */
function snapshot(commit: string): TestCoverage {
  return {
    version: 3,
    instrumentation: 'fixture',
    commit,
    tests: [
      { file: 'test/alpha.test.ts', complete: true, duration: 1_000, preconditions: [] },
      { file: 'test/beta.test.ts', complete: true, preconditions: [] },
    ],
    modules: [
      {
        file: 'src/pad.ts',
        sourceDigest: digestString(PAD),
        instrumented: true,
        blocks: [
          {
            ordinal: 0,
            kind: 'module',
            digest: digestString('module'),
            name: 'pad.ts',
            path: 'module',
            startLine: 1,
            endLine: 4,
            source: true,
            testFiles: ['test/beta.test.ts'],
          },
          {
            ordinal: 1,
            kind: 'function',
            owner: 0,
            digest: digestString('pad'),
            name: 'pad',
            path: 'pad',
            startLine: 1,
            endLine: 3,
            source: true,
            testFiles: ['test/beta.test.ts'],
          },
        ],
      },
    ],
  };
}
