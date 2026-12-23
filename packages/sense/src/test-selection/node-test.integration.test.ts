import { execFile } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeExecutionIndex } from './execution-format.js';
import { INSTRUMENTATION_ID } from '../instrument/identity.js';
import { coveringTests } from './reverse.js';
import { narrowByExecution, selectTestFiles } from './file-readers.js';
import { writeTestCoverage } from './coverage-snapshot.js';
import { recordedTimes } from '../recorded-durations.js';

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/node-test');
const at = (path: string): string => `${relative(repository, fixture)}/${path}`;
const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

/** Runs the fixture's own `run.mjs`, which is the whole wiring a `node:test` project writes. */
async function record(
  asked: Readonly<Record<string, string>> = {},
  before: (coverageFile: string) => Promise<void> = async () => {},
): Promise<{ coverageFile: string; stderr: string; passed: boolean }> {
  const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-node-test-'));
  temporary.push(directory);
  const coverageFile = resolve(directory, 'coverage.bin');
  await before(coverageFile);
  const { VARIANCE_AUTHORITY_RECORDING: _open, ...environment } = process.env;
  // A run with a failing case exits non-zero; what it recorded is still the answer.
  const { stderr, passed } = await execute(process.execPath, [resolve(fixture, 'run.mjs')], {
    cwd: fixture,
    env: { ...environment, ...asked, VARIANCE_AUTHORITY_COVERAGE: coverageFile, VARIANCE_AUTHORITY_CACHE: directory },
  }).then(
    ({ stderr }) => ({ stderr, passed: true }),
    (error: { stderr: string }) => ({ stderr: error.stderr, passed: false }),
  );
  return { coverageFile, stderr, passed };
}

async function compileMappedLabel(source = resolve(fixture, 'src/mapped-label.ts'), inlineSources = true): Promise<string> {
  const dist = resolve(fixture, 'dist');
  await mkdir(dist, { recursive: true });
  const output = await mkdtemp(resolve(dist, 'mapped-'));
  temporary.push(output);
  await execute(process.execPath, [
    resolve(repository, 'node_modules/typescript/bin/tsc'),
    '--ignoreConfig', '--target', 'ES2022', '--module', 'ESNext', '--sourceMap', '--outDir', output,
    ...(inlineSources ? ['--inlineSources'] : []), source,
  ]);
  return resolve(output, 'mapped-label.js');
}

describe('node:test, through @variance-authority/sense/node-test', () => {
  it('records each case under its declaration path, in ES modules and CommonJS test files', async () => {
    const { coverageFile } = await record();

    const names = decodeExecutionIndex(await readFile(coverageFile)).tests.map((test) => test.id);
    expect(names).toEqual(expect.arrayContaining([
      `${at('test/alpha.test.mjs')} > label > takes the alpha path`,
      `${at('test/beta.test.cjs')} > does not touch the label`,
    ]));
  });

  it('selects only the file that reached a changed line', async () => {
    const { coverageFile } = await record();
    const label = await readFile(resolve(fixture, 'src/label.cjs'), 'utf8');
    const line = label.slice(0, label.indexOf("return 'took A';")).split('\n').length;

    await expect(selectTestFiles(coverageFile, `--- a/${at('src/label.cjs')}\n+++ b/${at('src/label.cjs')}\n@@ -${line},1 +${line},1 @@\n-    return 'took A';\n+    return 'went A';`))
      .resolves.toEqual([at('test/alpha.test.mjs'), at('test/gamma.test.mjs')]);
  });

  it('records a case reaching an authored TypeScript line through mapped workspace output', async () => {
    const built = await compileMappedLabel();
    const settings = { FIXTURE_MAPPED: built };
    const { VARIANCE_AUTHORITY_RECORDING: _open, ...environment } = process.env;
    const { stdout } = await execute(process.execPath, ['--test', '--test-reporter=tap', resolve(fixture, 'test/mapped.test.mjs')], {
      cwd: fixture,
      env: { ...environment, ...settings },
    });
    expect(stdout).toContain('# pass 1');

    const { coverageFile, stderr, passed } = await record(settings);
    expect(passed, stderr).toBe(true);
    const index = decodeExecutionIndex(await readFile(coverageFile));
    const named = coveringTests(index, { file: at('src/mapped-label.ts'), line: 2 });
    expect(named.map((entry) => entry.id)).toEqual([`${at('test/mapped.test.mjs')} > takes the mapped branch`]);

    await expect(selectTestFiles(coverageFile, [
      `--- a/${at('src/mapped-label.ts')}`,
      `+++ b/${at('src/mapped-label.ts')}`,
      '@@ -2,1 +2,1 @@',
      "-  if (active) return 'mapped';",
      "+  if (active) return 'changed';",
    ].join('\n'))).resolves.toEqual([at('test/mapped.test.mjs')]);
  });

  it.each([
    ['a non-string source', { sources: [42] }],
    ['a non-string source root', { sources: ['mapped-label.ts'], sourceRoot: 42 }],
  ])('runs a test whose build map names %s', async (_label, map) => {
    const built = await compileMappedLabel();
    await writeFile(`${built}.map`, JSON.stringify({ version: 3, mappings: 'AAAA', ...map }));
    const { coverageFile, stderr, passed } = await record({ FIXTURE_MAPPED: built });
    expect(passed, stderr).toBe(true);
    const index = decodeExecutionIndex(await readFile(coverageFile));
    expect(coveringTests(index, { file: at('src/mapped-label.ts'), line: 2 })).toEqual([]);
  });

  it.each([
    ['before the run', false, undefined],
    ['during the run', true, undefined],
    ['with its embedded map text removed during the run', true, 'remove'],
    ['with newer text in its map during the run', true, 'replace'],
  ])('refuses mapped attribution when source moves %s', async (_label, inFlight, changeMap) => {
    const directory = await mkdtemp(resolve(fixture, 'src/stale-'));
    temporary.push(directory);
    const input = resolve(directory, 'mapped-label.ts');
    const original = await readFile(resolve(fixture, 'src/mapped-label.ts'), 'utf8');
    await writeFile(input, original);
    const built = await compileMappedLabel(input);
    if (!inFlight) await writeFile(input, `export function unrelated() { return 'other'; }\n${original}`);

    const { coverageFile, stderr, passed } = await record({
      FIXTURE_MAPPED: built,
      ...(inFlight ? { FIXTURE_CHANGE_SOURCE: input } : {}),
      ...(changeMap === undefined ? {} : { FIXTURE_CHANGE_MAP: `${built}.map`, FIXTURE_MAP_CHANGE: changeMap }),
    });
    expect(passed, stderr).toBe(true);
    const index = decodeExecutionIndex(await readFile(coverageFile));
    expect(coveringTests(index, { file: at(relative(fixture, input)), line: 2 })).toEqual([]);
  });

  it('records excluded output whose map embeds no source text under that source, as every seam does', async () => {
    const built = await compileMappedLabel(undefined, false);
    const { coverageFile, stderr, passed } = await record({ FIXTURE_MAPPED: built });
    expect(passed, stderr).toBe(true);
    const index = decodeExecutionIndex(await readFile(coverageFile));
    const named = coveringTests(index, { file: at('src/mapped-label.ts'), line: 2 });
    expect(named.map((entry) => entry.id)).toEqual([`${at('test/mapped.test.mjs')} > takes the mapped branch`]);
  });

  it('leaves out the files a selection skips, and counts them against the files it was given', async () => {
    const { coverageFile, stderr } = await record({ FIXTURE_SKIP: JSON.stringify([at('test/beta.test.cjs')]) });

    const names = decodeExecutionIndex(await readFile(coverageFile)).tests.map((test) => test.id);
    expect(names).toEqual(expect.arrayContaining([`${at('test/alpha.test.mjs')} > label > takes the alpha path`]));
    expect(names.some((name) => name.includes('beta.test.cjs'))).toBe(false);
    expect(stderr).toContain('variance-authority: selected 2 of 3');
  });

  it('starts the longest file first, and says so', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-node-order-'));
    temporary.push(directory);
    // One file at a time, each process writing down the file it was started for.
    const preload = resolve(directory, 'one-at-a-time.cjs');
    const started = resolve(directory, 'started');
    await writeFile(preload, [
      "const os = require('node:os'); os.availableParallelism = () => 1; require('node:module').syncBuiltinESMExports();",
      `if (/\\.test\\./.test(process.argv[1] ?? '')) require('node:fs').appendFileSync(${JSON.stringify(started)}, require('node:path').basename(process.argv[1]) + '\\n');`,
    ].join('\n'));
    const recorded = { 'alpha.test.mjs': 10, 'beta.test.cjs': 400, 'gamma.test.mjs': 90 };

    const { stderr } = await record({ NODE_OPTIONS: `--require ${preload}` }, (coverageFile) => writeTestCoverage(coverageFile, {
      version: 3,
      instrumentation: INSTRUMENTATION_ID,
      commit: 'a'.repeat(40),
      tests: Object.entries(recorded).map(([file, duration]) => ({ file: at(`test/${file}`), complete: true, preconditions: [], duration })),
      modules: [],
    }));

    expect((await readFile(started, 'utf8')).trim().split('\n')).toEqual(['beta.test.cjs', 'gamma.test.mjs', 'alpha.test.mjs']);
    expect(stderr).toContain('variance-authority: files start longest first, by the times recorded at aaaaaaaaaaaa');
  });

  it('records what each file took, which the next run orders by', async () => {
    const first = await record();
    const recorded = recordedTimes(first.coverageFile);
    if ('unread' in recorded) throw new Error(recorded.unread);
    expect([...recorded.times.keys()].sort()).toEqual(['alpha.test.mjs', 'beta.test.cjs', 'gamma.test.mjs'].map((file) => at(`test/${file}`)));
    expect([...recorded.times.values()].every((took) => took > 0)).toBe(true);

    const { stderr } = await record({}, (coverageFile) => copyFile(first.coverageFile, coverageFile));
    expect(stderr).toMatch(/files start .*, by the times recorded at /);
  });

  it('keeps `skip` and `only` on what the module exports', async () => {
    const { coverageFile, stderr } = await record();

    expect(stderr).not.toContain('is not a function');
    const names = decodeExecutionIndex(await readFile(coverageFile)).tests.map((test) => test.id);
    expect(names).toContain(`${at('test/gamma.test.mjs')} > modifiers > runs under only`);
    expect(names.some((name) => name.includes('never runs') || name.includes('is skipped'))).toBe(false);
  });

  it('records a file whose case failed as incomplete, so no selection leaves it out', async () => {
    const { coverageFile, stderr } = await record({ FIXTURE_FAILING: '1' });

    expect(stderr).toContain('not ok');
    expect(stderr).toContain('failing.test.cjs');

    const { incomplete, whole } = await narrowByExecution(coverageFile, `--- a/${at('src/label.cjs')}\n+++ b/${at('src/label.cjs')}\n@@ -1,1 +1,1 @@\n-a\n+b`);
    expect(incomplete).toContain(at('test/failing.test.cjs'));
    expect(whole).not.toContain(at('test/failing.test.cjs'));
  });
});
