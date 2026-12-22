import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeTestCoverage } from './format.js';
import { selectTestFiles } from './file-readers.js';
import { lineAt, linesOf } from './case-lines.js';
import { recordedCases } from './case-record.js';
import { decodeExecutionIndex } from './execution-format.js';
import { openSetColumns } from './execution-set-format.js';
import { coveringTests } from './reverse.js';
const { decodeStory } = (await import('../../dist/story/decode.js')) as typeof import('../story/decode.js');

// The story format is a CommonJS sandbox module whose own requires resolve only
// once built, so it is read from `dist/` as the seam itself loads it.
const { answerStory } = (await import('../../dist/story/answer.js')) as typeof import('../story/answer.js');
/** A story read whole as `variance story --whole --format json` reads it. */
interface ToldStop { readonly place?: { readonly name: string }; readonly arms?: readonly { readonly path: string }[] }
const toldJson = (root: string, path: string) => {
  const answer = answerStory({ path, root, json: true, whole: true });
  if ('refused' in answer) throw new Error(answer.refused);
  return JSON.parse(answer.text) as { name: string; unresolved: string[]; files: string[]; opening?: { before?: string[]; route?: string[] }; reading: { lines: ToldStop[] } };
};
const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/external-rstest');
// Recorded names are relative to the checkout, and the fixture sits inside it.
const at = (path: string): string => `${relative(repository, fixture)}/${path}`;
const rstest = resolve(repository, 'node_modules/@rstest/core/bin/rstest.js');
const temporary: string[] = [];

/** The config is named absolutely: Rstest resolves a relative one against the nearest package. */
const run = (config: string, directory: string, env: NodeJS.ProcessEnv = {}): Promise<unknown> => execute(
  process.execPath,
  [rstest, 'run', '-c', resolve(fixture, config)],
  {
    cwd: fixture,
    env: {
      ...process.env,
      VARIANCE_AUTHORITY_COVERAGE: resolve(directory, 'coverage.bin'),
      VARIANCE_AUTHORITY_CACHE: directory,
      ...env,
    },
  },
);

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('the Rstest integration', () => {
  it('records modules Rspack bundled and SWC transpiled, and selects the test that covered a changed line', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-rstest-'));
    temporary.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    await run('rstest.config.mjs', directory);

    const source = await readFile(resolve(fixture, 'src/decide.ts'), 'utf8');
    const lineOf = (returned: string): number =>
      source.slice(0, source.indexOf(`return '${returned}'`)).split('\n').length;
    const changing = (returned: string, to: string): string => `--- a/${at('src/decide.ts')}
+++ b/${at('src/decide.ts')}
@@ -${lineOf(returned)},1 +${lineOf(returned)},1 @@
-    return '${returned}';
+    return '${to}';`;

    // The lines are the author's, not the bundle's: SWC moved every one of them
    // and the loader read them back through the map it was handed.
    await expect(selectTestFiles(coverageFile, changing('A', 'Alpha')))
      .resolves.toEqual([at('test/alpha.case.ts')]);

    // `alpha.case.ts` holds an `it.skip` whose body would reach the `B` branch,
    // and it is still not selected when that branch changes: a skipped test
    // does not run, so it cannot fail, and excluding the file it sits in costs
    // nothing. Removing the `.skip` is an edit to `test/alpha.case.ts`, which is
    // a precondition of alpha's own record, so the record stops applying the
    // moment that test could run.
    const onB = await selectTestFiles(coverageFile, changing('B', 'Beta'));
    expect(onB).toContain(at('test/beta.case.ts'));
    expect(onB).not.toContain(at('test/alpha.case.ts'));

    const coverage = decodeTestCoverage(await readFile(coverageFile));
    expect(coverage.modules.map((module) => module.file)).toContain(at('src/decide.ts'));
    // Whole, skipped test and all — see `usableOutcome` in `finished-files.ts`
    // for why a skip leaves the record usable as evidence where a failure does
    // not.
    expect(coverage.tests.map((test) => [test.file, test.complete])).toEqual([
      [at('test/alpha.case.ts'), true],
      [at('test/beta.case.ts'), true],
    ]);
    // The project's setup file stayed configured and is a precondition of every
    // observation. `src/decide.ts` is not one: a precondition is a file the
    // answer depended on that the instrument could not see inside, and an
    // instrumented module is one it could.
    expect(coverage.tests[0]!.preconditions.map((precondition) => precondition.name)).toEqual([
      at('rstest.config.mjs'),
      at('test/alpha.case.ts'),
      at('test/setup.mjs'),
    ]);
  }, 120_000);

  it('records setup inputs as preconditions and keeps a case’s own reach', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-rstest-setup-'));
    temporary.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    const marker = resolve(directory, 'global-setup.txt');
    await run('rstest.global-setup.config.mjs', directory, { FIXTURE_GLOBAL_SETUP_MARK: marker });
    expect(await readFile(marker, 'utf8')).toBe('A');

    const bytes = await readFile(coverageFile);
    const coverage = decodeTestCoverage(bytes);
    const input = at('src/setup-input.ts');
    const tests = [at('test/uses-global-setup-dom.ts'), at('test/uses-global-setup.ts')];
    for (const test of tests) {
      const governed = coverage.tests.find(({ file }) => file === test);
      expect(governed?.preconditions.map(({ name }) => name), test).toEqual(expect.arrayContaining([input, at('src/decide.ts')]));
    }
    const other = coverage.tests.find(({ file }) => file === at('test/gamma.injected.ts'));
    expect(other?.preconditions.map(({ name }) => name)).toBeDefined();
    expect(other?.preconditions.map(({ name }) => name)).not.toContain(input);
    const diff = `--- a/${input}\n+++ b/${input}\n@@ -2,1 +2,1 @@\n-  return 'alpha';\n+  return 'gamma';`;
    await expect(selectTestFiles(coverageFile, diff)).resolves.toEqual(tests);

    const index = decodeExecutionIndex(bytes);
    const file = at('src/decide.ts');
    expect(coveringTests(index, { file, line: 10 }).map(({ name }) => name)).toEqual(['reads the setup value and takes the beta path itself']);
    expect(coveringTests(index, { file, line: 5 })).toEqual([]);
  }, 120_000);

  it('holds a case two projects ran to the longer of their limits', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-rstest-projects-'));
    temporary.push(directory);
    await run('rstest.projects.config.mjs', directory);

    const index = decodeExecutionIndex(await readFile(resolve(directory, 'coverage.bin')));
    expect(index.tests.map((test) => test.limit)).toEqual([6543, 3210, 6543]);
  }, 120_000);

  it('names the individual cases of a file, and gives a branch only to the case that walked it', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-rstest-cases-'));
    temporary.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    await run('rstest.cases.config.mjs', directory);

    // Beside the snapshot, never inside it.
    const index = decodeExecutionIndex(await readFile(coverageFile));
    // `globals` is off here, so the registrars under test are the ones on the
    // object an import of `@rstest/core` compiles to, and the coordinate is
    // read off `expect.getState()` at call time. The case that only reads a
    // global is named though it crossed nothing; the skipped one never reaches
    // the registrar's callback, so it is absent.
    expect(index.tests.map((test) => test.id)).toEqual([
      at("test/alpha.case.ts > ran after the project's own setup file"),
      at('test/alpha.case.ts > takes the alpha path'),
      at('test/beta.case.ts > takes the beta path'),
    ]);

    // The case's own timeout where it gave one, and the run's otherwise.
    expect(index.tests.map((test) => test.limit)).toEqual([4321, 3210, 4321]);

    const decide = index.modules.find((module) => module.file === at('src/decide.ts'));
    expect(decide).toBeDefined();
    const source = await readFile(resolve(fixture, 'src/decide.ts'), 'utf8');
    // The innermost region holding the branch's line: the module's own region
    // holds it too, and that one is the file's evaluation rather than its turn.
    const walking = (returned: string): readonly string[] => {
      const line = source.slice(0, source.indexOf(`return '${returned}'`)).split('\n').length;
      const block = decide!.blocks
        .filter((candidate) => candidate.startLine <= line && line <= candidate.endLine)
        .sort((left, right) => left.startLine - right.startLine)
        .at(-1);
      expect(block, returned).toBeDefined();
      return block!.crossings.map((crossing) => index.tests[crossing.test]!.id).sort();
    };
    // One branch, one case. The other case of the suite imported the same
    // module and never took this turn, and the ambient bucket every case is
    // credited with holds the file's evaluation, not its branches.
    expect(walking('A')).toEqual([at('test/alpha.case.ts > takes the alpha path')]);
    expect(walking('B')).toEqual([at('test/beta.case.ts > takes the beta path')]);

    // The test's own statement on line 5 is what took the alpha turn.
    const bytes = await readFile(coverageFile);
    const alpha = index.tests.findIndex((test) => test.id === at('test/alpha.case.ts > takes the alpha path'));
    const module = index.modules.indexOf(decide!);
    const turn = source.slice(0, source.indexOf("return 'A'")).split('\n').length;
    const block = decide!.blocks.findLastIndex((candidate) => candidate.startLine <= turn && turn <= candidate.endLine);
    expect(lineAt(linesOf(openSetColumns(recordedCases(bytes))!.testLines, alpha)!, module, block)).toEqual({ line: 5, ambient: false });
  }, 120_000);

  it('names a case declared with the realm\'s registrars, the spelling the other configurations never take', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-rstest-injected-'));
    temporary.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    await run('rstest.injected.config.mjs', directory);

    // The seam wraps the registrars on the realm and on the object an import
    // of `@rstest/core` compiles to. Two placements is two things to be wrong
    // about, and a placement no configuration exercises is one that records
    // nothing without saying so — which is how the equivalent hole in the Jest
    // seam survived until somebody outside the project read the page.
    const index = decodeExecutionIndex(await readFile(coverageFile));
    expect(index.tests.map((test) => test.id)).toEqual([
      at('test/gamma.injected.ts > takes the gamma path with the registrars on the realm'),
    ]);

    const decide = index.modules.find((module) => module.file === at('src/decide.ts'));
    expect(decide).toBeDefined();
    const source = await readFile(resolve(fixture, 'src/decide.ts'), 'utf8');
    const line = source.slice(0, source.indexOf("return 'G'")).split('\n').length;
    const block = decide!.blocks
      .filter((candidate) => candidate.startLine <= line && line <= candidate.endLine)
      .sort((left, right) => left.startLine - right.startLine)
      .at(-1);
    expect(block).toBeDefined();
    // Named in the index *and* holding the branch it walked: a case the seam
    // reaches halfway is worse than one it misses, because it reads as an
    // answer.
    expect(block!.crossings.map((crossing) => index.tests[crossing.test]!.id)).toEqual([
      at('test/gamma.injected.ts > takes the gamma path with the registrars on the realm'),
    ]);
  }, 120_000);
  it('writes a story for each case it runs under `VARIANCE_AUTHORITY_STORY=1`, and the same recording as without it', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-rstest-story-'));
    temporary.push(directory);
    const plain = resolve(directory, 'plain');
    const taped = resolve(directory, 'story');
    await run('rstest.config.mjs', plain);
    await run('rstest.config.mjs', taped, { VARIANCE_AUTHORITY_STORY: '1' });
    const written = async (into: string): Promise<string[]> =>
      (await readdir(into, { recursive: true })).filter((path) => path.endsWith('.story'));

    expect(await written(plain)).toEqual([]);
    const names = await Promise.all((await written(taped)).map(async (path) =>
      decodeStory(await readFile(resolve(taped, path))).name));
    // The `it.skip` in alpha runs nothing, so it tapes nothing.
    expect(names.sort()).toEqual(["ran after the project's own setup file", 'takes the alpha path', 'takes the beta path']);
    // Each run records the duration its runner reported, which two runs never
    // share; every file and every case has one, and the rest of the two
    // recordings is the same.
    const recorded = async (into: string): Promise<unknown> => {
      const { tests, ...rest } = decodeTestCoverage(await readFile(resolve(into, 'coverage.bin')));
      expect(tests.every((test) => test.duration !== undefined)).toBe(true);
      const cases = decodeExecutionIndex(await readFile(resolve(into, 'coverage.bin')));
      expect(cases.tests.length).toBeGreaterThan(0);
      expect(cases.tests.every((test) => test.duration !== undefined)).toBe(true);
      return {
        ...rest,
        tests: tests.map(({ duration: _, ...test }) => test),
        cases: { ...cases, tests: cases.tests.map(({ duration: _, times, ...test }) => ({ ...test, timedLines: times?.map(({ line }) => line) })) },
      };
    };
    expect(await recorded(taped)).toEqual(await recorded(plain));
  }, 120_000);

  it('names every region a story went through by its coordinate in the record beside it', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-rstest-route-'));
    temporary.push(directory);
    await run('rstest.config.mjs', directory, { VARIANCE_AUTHORITY_STORY: '1' });
    const taped = (await readdir(directory, { recursive: true })).filter((path) => path.endsWith('.story'));
    const alpha = taped.map((path) => resolve(directory, path))
      .find((path) => toldJson(repository, path).name === 'takes the alpha path');
    const route = toldJson(repository, alpha!);

    // A row of the tape names the module and the text it ran; the record
    // beside it holds that text's regions, so nothing is left as a bare file.
    expect(route.unresolved).toEqual([]);
    const stop = route.reading.lines.find((line) => line.place?.name === 'decide');
    expect(stop).toMatchObject({
      place: { file: at('src/decide.ts'), at: `${at('src/decide.ts')}#decide/entry` },
      arms: [{ path: 'if#0/then', at: `${at('src/decide.ts')}#decide/if#0/then` }],
    });
  }, 120_000);
});
