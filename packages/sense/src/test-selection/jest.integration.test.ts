import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeTestCoverage } from './format.js';
import { selectTestFiles } from './file-readers.js';
import { decodeExecutionIndex } from './execution-format.js';
import { lineAt, linesOf } from './case-lines.js';
import { caseSectionsOf, recordedCases } from './case-record.js';
import { journeyGaps, openSetColumns } from './execution-set-format.js';
import { finalizeJestJourneys, stitchJourneyArtifacts } from './jest-journey-artifact.js';
const { decodeStory } = (await import('../../dist/story/decode.js')) as typeof import('../story/decode.js');

// The story format is a CommonJS sandbox module whose own requires resolve only
// once built, so it is read from `dist/` as the jest seam itself loads it.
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
const fixture = resolve(repository, 'packages/sense/test/fixtures/external-jest');
// Recorded names are relative to the checkout, and the fixture sits inside it.
const at = (path: string): string => `${relative(repository, fixture)}/${path}`;
const jest = resolve(repository, 'node_modules/jest/bin/jest.js');
const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe('the Jest integration', () => {
  it('records which files each test loaded under the loads recipe, with one bucket per file and no case index', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-'));
    temporary.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    const env = {
      ...process.env,
      VARIANCE_AUTHORITY_COVERAGE: coverageFile,
      VARIANCE_AUTHORITY_JEST_CACHE: resolve(directory, 'cache'),
      VARIANCE_AUTHORITY_CACHE: directory,
      FIXTURE_MODE: 'loads',
    };
    for (const testFile of ['test/alpha.case.ts', 'test/beta.case.ts', 'test/delta.case.ts']) {
      await execute(process.execPath, [jest, '--config', resolve(fixture, 'jest.config.mjs'), '--watchman=false', testFile], { cwd: fixture, env });
    }

    const coverage = decodeTestCoverage(await readFile(coverageFile));
    expect(coverage.modules.filter((module) => module.file === at('src/decide.ts')).map((module) => [module.file, module.instrumented, module.blocks])).toEqual([
      [at('src/decide.ts'), false, []],
    ]);
    const { index, before, last } = caseSectionsOf(await readFile(coverageFile));
    expect({ index, before, last }).toEqual({ index: undefined, before: undefined, last: undefined });
    const source = await readFile(resolve(fixture, 'src/decide.ts'), 'utf8');
    const line = source.slice(0, source.indexOf("return 'A'")).split('\n').length;
    // Every file that loaded the module, whichever line it reached.
    await expect(selectTestFiles(coverageFile, `--- a/${at('src/decide.ts')}
+++ b/${at('src/decide.ts')}
@@ -${line},1 +${line},1 @@
-    return 'A';
+    return 'Alpha';`)).resolves.toEqual([at('test/alpha.case.ts'), at('test/beta.case.ts'), at('test/delta.case.ts')]);
  });

  it('records tests transformed by @swc/jest beside the project\'s own setup file and reporter, and selects the one that covered a changed line', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-'));
    temporary.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    const cacheDirectory = resolve(directory, 'cache');
    const run = (testFile: string): Promise<unknown> => execute(
      process.execPath,
      [jest, '--config', resolve(fixture, 'jest.config.mjs'), '--watchman=false', testFile],
      {
        cwd: fixture,
        env: {
          ...process.env,
          VARIANCE_AUTHORITY_COVERAGE: coverageFile,
          VARIANCE_AUTHORITY_JEST_CACHE: cacheDirectory,
          VARIANCE_AUTHORITY_CACHE: directory,
        },
      },
    );

    await run('test/alpha.case.ts');
    await run('test/beta.case.ts');
    await run('test/gamma.case.ts');

    // The case's own timeout where it gave one, and the run's otherwise.
    const recorded = decodeExecutionIndex(await readFile(coverageFile)).tests;
    const limitOf = (name: string): number | undefined => recorded.find((test) => test.name === name)?.limit;
    expect(limitOf('takes the alpha path')).toBe(3210);
    expect(limitOf('takes the beta path')).toBe(4321);

    const source = await readFile(resolve(fixture, 'src/decide.ts'), 'utf8');
    const line = source.slice(0, source.indexOf("return 'A'")).split('\n').length;
    const diff = `--- a/${at('src/decide.ts')}
+++ b/${at('src/decide.ts')}
@@ -${line},1 +${line},1 @@
-    return 'A';
+    return 'Alpha';`;
    await expect(selectTestFiles(coverageFile, diff)).resolves.toEqual([at('test/alpha.case.ts')]);
    // gamma entered the `G` branch, reset the registry, and required the module
    // again: the second evaluation must not zero what the first counted.
    const gammaLine = source.slice(0, source.indexOf("return 'G'")).split('\n').length;
    await expect(selectTestFiles(coverageFile, `--- a/${at('src/decide.ts')}
+++ b/${at('src/decide.ts')}
@@ -${gammaLine},1 +${gammaLine},1 @@
-    return 'G';
+    return 'Gamma';`)).resolves.toEqual([at('test/gamma.case.ts')]);

    // `alpha.case.ts` holds an `it.skip` whose body would reach the `B` branch,
    // and it is still not selected when that branch changes: a skipped test does
    // not run, so it cannot fail, and excluding the file it sits in costs
    // nothing. Removing the `.skip` is an edit to `test/alpha.case.ts`, which is
    // a precondition of alpha's own record, so the record stops applying the
    // moment that test could run.
    const betaLine = source.slice(0, source.indexOf("return 'B'")).split('\n').length;
    const onB = await selectTestFiles(coverageFile, `--- a/${at('src/decide.ts')}
+++ b/${at('src/decide.ts')}
@@ -${betaLine},1 +${betaLine},1 @@
-  return 'B';
+  return 'Beta';`);
    expect(onB).toContain(at('test/beta.case.ts'));
    expect(onB).not.toContain(at('test/alpha.case.ts'));

    const coverage = decodeTestCoverage(await readFile(coverageFile));
    expect(coverage.modules.filter((module) => module.instrumented).map((module) => module.file)).toEqual([at('src/decide.ts')]);
    // Whole, skipped test and all — see `usableOutcome` in `vitest.ts` for why a
    // skip leaves the record usable as evidence where a failure does not.
    expect(coverage.tests.map((test) => [test.file, test.complete])).toEqual([
      [at('test/alpha.case.ts'), true],
      [at('test/beta.case.ts'), true],
      [at('test/gamma.case.ts'), true],
    ]);
    // Jest times the environment and the setup files; the setup module marks
    // where collecting ended, when jest-circus started the file's run.
    expect(coverage.tests.map((test) => [test.file, Object.keys(test.phases ?? {}).sort()])).toEqual([
      [at('test/alpha.case.ts'), ['cases', 'collect', 'environment', 'setup']],
      [at('test/beta.case.ts'), ['cases', 'collect', 'environment', 'setup']],
      [at('test/gamma.case.ts'), ['cases', 'collect', 'environment', 'setup']],
    ]);
    // The project's setup file holds a 150 ms `beforeAll` and freezes the
    // test's clock: the hook is in the cases, and the frozen clock moves no mark.
    expect(coverage.tests.every((test) => (test.phases?.cases ?? 0) >= 150)).toBe(true);
    // The project's setup files stayed configured and are preconditions of
    // every observation. `src/decide.ts` is not one: a precondition is a file
    // the answer depended on that the instrument could not see inside, and an
    // instrumented module is one it could — its digest is on its own row and a
    // change to its text is caught by re-cutting its regions.
    expect(coverage.tests[0]!.preconditions.map((precondition) => precondition.name)).toEqual(expect.arrayContaining([
      at('jest.config.mjs'),
      at('test/alpha.case.ts'),
      at('test/environment.ts'),
      at('test/polyfill.cjs'),
      at('test/setup.cjs'),
    ]));
    // The project's reporter stayed configured and ran.
    await expect(readFile(resolve(directory, 'user-reporter.txt'), 'utf8')).resolves.toBe('ran\n');

    // A warm run: Jest serves the probed text from its cache without calling
    // the transformer, and the checkout still says what the probes meant.
    await run('test/alpha.case.ts');
    await expect(selectTestFiles(coverageFile, diff)).resolves.toEqual([at('test/alpha.case.ts')]);
  }, 120_000);

  it('assembles shard artifacts while giving a branch only to the case that walked it', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-cases-'));
    temporary.push(directory);
    const journeyFiles = [resolve(directory, 'journeys-0.bin'), resolve(directory, 'journeys-1.bin')];
    const run = async (journeyFile: string, testFiles: readonly string[]): Promise<void> => {
      await execute(
        process.execPath,
        [jest, '--config', resolve(fixture, 'jest.cases.config.mjs'), '--watchman=false', ...testFiles],
        {
          cwd: fixture,
          env: {
            ...process.env,
            VARIANCE_AUTHORITY_JOURNEYS: journeyFile,
            VARIANCE_AUTHORITY_JEST_CACHE: `${journeyFile}.cache`,
            VARIANCE_AUTHORITY_CACHE: directory,
          },
        },
      );
      await expect(readFile(journeyFile)).rejects.toThrow();
      await finalizeJestJourneys(journeyFile);
    };
    await Promise.all([
      run(journeyFiles[0]!, ['test/alpha.case.ts', 'test/delta.case.ts', 'test/each.case.ts']),
      run(journeyFiles[1]!, ['test/beta.case.ts', 'test/gamma.case.ts']),
    ]);

    const assembled = resolve(directory, 'journeys.bin');
    const stitched = await stitchJourneyArtifacts(journeyFiles, assembled);
    // The shards named nothing missing, and the stitch carries that forward
    // rather than dropping the names a shard held.
    expect(stitched).toMatchObject({ unrecorded: [], unclaimed: [] });
    expect(stitched.silent).toBeUndefined();
    expect(journeyGaps(await readFile(assembled))).toEqual({ unrecorded: [], unclaimed: [], heads: [] });
    const reversed = resolve(directory, 'journeys-reversed.bin');
    await stitchJourneyArtifacts([...journeyFiles].reverse(), reversed);
    await expect(readFile(reversed)).resolves.toEqual(await readFile(assembled));
    const index = decodeExecutionIndex(await readFile(assembled));
    // Every case that ran, by the name the runner resolved, the one that only
    // reads a global among them though it crossed nothing. The skipped one is
    // absent: it is never handed to the runner, so it opens no scope at all.
    // `delta.case.ts` among them, which is the placement a search of the realm
    // cannot reach: it imported `it` from `@jest/globals`, so the binding it
    // declared with was never the one on `globalThis`. The runner announces it
    // like any other case and the seam takes its enclosure from the event.
    expect(index.tests.map((test) => test.id)).toEqual([
      at("test/alpha.case.ts > ran after the project's own setup file"),
      at('test/alpha.case.ts > takes the alpha path'),
      at('test/beta.case.ts > takes the beta path'),
      at('test/delta.case.ts > takes the delta path with registrars it imported'),
      at('test/each.case.ts > takes the alpha path from a table'),
      at('test/each.case.ts > takes the beta path from a table'),
      at('test/gamma.case.ts > keeps what it entered before the module registry was reset'),
    ]);

    const decide = index.modules.find((module) => module.file === at('src/decide.ts'));
    expect(decide).toBeDefined();
    const named = (test: number): string => index.tests[test]!.id;
    const source = await readFile(resolve(fixture, 'src/decide.ts'), 'utf8');
    // The innermost region holding the branch's line: the module's own region
    // holds it too, and that one is the file's evaluation rather than its turn.
    const walking = (branch: string): readonly string[] => {
      const line = source.slice(0, source.indexOf(`return '${branch}'`)).split('\n').length;
      const holding = decide!.blocks
        .filter((candidate) => candidate.startLine <= line && line <= candidate.endLine)
        .sort((left, right) => left.startLine - right.startLine);
      const block = holding.at(-1);
      expect(block, branch).toBeDefined();
      return block!.crossings.map((crossing) => named(crossing.test)).sort();
    };
    // One branch, one case. The other cases of the same file imported the same
    // module and never took this turn, and the ambient bucket every case is
    // credited with holds the file's evaluation, not its branches.
    expect(walking('A')).toEqual([
      at('test/alpha.case.ts > takes the alpha path'),
      at('test/each.case.ts > takes the alpha path from a table'),
    ]);
    expect(walking('B')).toEqual([
      at('test/beta.case.ts > takes the beta path'),
      at('test/each.case.ts > takes the beta path from a table'),
      at('test/gamma.case.ts > keeps what it entered before the module registry was reset'),
    ]);
    expect(walking('G')).toEqual([
      at('test/gamma.case.ts > keeps what it entered before the module registry was reset'),
    ]);
    // And the imported-registrar case owns its branch alone, rather than being
    // named in the index and then credited with the whole file: a case the seam
    // reaches only halfway is worse than one it misses, because it reads as an
    // answer.
    expect(walking('D')).toEqual([
      at('test/delta.case.ts > takes the delta path with registrars it imported'),
    ]);
  }, 120_000);

  it('rests each test on its own inline project\'s setup and environment files, and on no other project\'s', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-projects-'));
    temporary.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    await execute(
      process.execPath,
      [jest, '--config', resolve(fixture, 'jest.projects.config.mjs'), '--watchman=false'],
      {
        cwd: fixture,
        env: {
          ...process.env,
          VARIANCE_AUTHORITY_COVERAGE: coverageFile,
          VARIANCE_AUTHORITY_JEST_CACHE: resolve(directory, 'cache'),
          VARIANCE_AUTHORITY_CACHE: directory,
        },
      },
    );

    const preconditions = new Map(decodeTestCoverage(await readFile(coverageFile)).tests
      .map((test) => [test.file, test.preconditions.map((precondition) => precondition.name)]));
    const alpha = preconditions.get(at('test/alpha.case.ts'));
    const beta = preconditions.get(at('test/beta.case.ts'));

    expect(alpha).toEqual(expect.arrayContaining([at('test/polyfill.cjs'), at('test/setup.cjs')]));
    expect(alpha).not.toContain(at('test/environment.ts'));
    expect(beta).toContain(at('test/environment.ts'));
    expect(beta).not.toContain(at('test/polyfill.cjs'));
    expect(beta).not.toContain(at('test/setup.cjs'));
    // What the author declared is declared for every project.
    expect(alpha).toContain(at('jest.projects.config.mjs'));
    expect(beta).toContain(at('jest.projects.config.mjs'));
  }, 120_000);
  it('writes a story for each case it runs under `VARIANCE_AUTHORITY_STORY=1`, and the same recording as without it', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-story-'));
    temporary.push(directory);
    const run = async (story: boolean): Promise<string> => {
      const into = resolve(directory, story ? 'story' : 'plain');
      await execute(
        process.execPath,
        [jest, '--config', resolve(fixture, 'jest.config.mjs'), '--watchman=false', 'test/alpha.case.ts'],
        {
          cwd: fixture,
          env: {
            ...process.env,
            VARIANCE_AUTHORITY_COVERAGE: resolve(into, 'coverage.bin'),
            VARIANCE_AUTHORITY_JEST_CACHE: resolve(into, 'cache'),
            VARIANCE_AUTHORITY_CACHE: into,
            ...(story ? { VARIANCE_AUTHORITY_STORY: '1' } : {}),
          },
        },
      );
      return into;
    };

    const plain = await run(false);
    const taped = await run(true);
    const written = async (into: string): Promise<string[]> =>
      (await readdir(into, { recursive: true })).filter((path) => path.endsWith('.story'));

    expect(await written(plain)).toEqual([]);
    const names = await Promise.all((await written(taped)).map(async (path) =>
      decodeStory(await readFile(resolve(taped, path))).name));
    // The `it.skip` in alpha runs nothing, so it tapes nothing.
    expect(names.sort()).toEqual(['ran after the project\'s own setup file', 'takes the alpha path']);
    // Each region the case went through is named by its coordinate in the record beside the story.
    const alpha = (await written(taped)).map((path) => resolve(taped, path))
      .find((path) => toldJson(repository, path).name === 'takes the alpha path');
    const route = toldJson(repository, alpha!);
    expect(route.unresolved).toEqual([]);
    // The hook's statement opens the case as a hook's line, and the test's as a test's.
    expect(route.opening?.before).toContain('hook line 4');
    expect(route.opening?.route?.[0]).toBe('test line 8');
    expect(route.reading.lines.find((line) => line.place?.name === 'decide')).toMatchObject({
      place: { file: at('src/decide.ts'), at: `${at('src/decide.ts')}#decide/entry` },
      arms: [{ path: 'if#0/then', at: `${at('src/decide.ts')}#decide/if#0/then` }],
    });
    // Each run records the duration its runner reported, which two runs never
    // share; every file and every case has one, and the rest of the two
    // recordings is the same.
    const recorded = async (into: string): Promise<unknown> => {
      const { tests, ...rest } = decodeTestCoverage(await readFile(resolve(into, 'coverage.bin')));
      expect(tests.every((test) => test.duration !== undefined && test.phases !== undefined)).toBe(true);
      const cases = decodeExecutionIndex(await readFile(resolve(into, 'coverage.bin')));
      expect(cases.tests.length).toBeGreaterThan(0);
      expect(cases.tests.every((test) => test.duration !== undefined)).toBe(true);
      return {
        ...rest,
        tests: tests.map(({ duration: _, phases: __, ...test }) => test),
        cases: { ...cases, tests: cases.tests.map(({ duration: _, times, ...test }) => ({ ...test, timedLines: times?.map(({ line }) => line) })) },
      };
    };
    expect(await recorded(taped)).toEqual(await recorded(plain));
  }, 120_000);
  it('names the test\'s own line where a case printed under `VARIANCE_AUTHORITY_STORY=1`, and notes the line on its story', async () => {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-prints-'));
    temporary.push(directory);
    // Jest buffers what a case prints when it reports quietly and prints it at once when verbose.
    for (const verbose of ['--verbose=false', '--verbose']) {
      const into = resolve(directory, verbose);
      const { stdout, stderr } = await execute(
        process.execPath,
        [jest, '--config', resolve(fixture, 'jest.config.mjs'), '--watchman=false', verbose, '--testMatch', '<rootDir>/test/prints.console.ts'],
        {
          cwd: fixture,
          env: {
            ...process.env,
            VARIANCE_AUTHORITY_COVERAGE: resolve(into, 'coverage.bin'),
            VARIANCE_AUTHORITY_JEST_CACHE: resolve(into, 'cache'),
            VARIANCE_AUTHORITY_CACHE: into,
            VARIANCE_AUTHORITY_STORY: '1',
          },
        },
      );
      // Each printed line is followed by where it was printed, a warning's by the frames above it too.
      const lines = `${stdout}\n${stderr}`.split('\n');
      const origins = lines.flatMap((line, at) => (/^\s+console\.(log|warn)$/.test(line) ? [lines.slice(at).find((next) => /^\s+at /.test(next))!.trim()] : []));
      expect(origins, verbose).toEqual([
        expect.stringMatching(/\(test\/prints\.console\.ts:4:\d+\)$/),
        expect.stringMatching(/\(test\/prints\.console\.ts:5:\d+\)$/),
      ]);
      const [story] = (await readdir(into, { recursive: true })).filter((path) => path.endsWith('.story'));
      expect(decodeStory(await readFile(resolve(into, story!))).notes.map(([, text]) => text).filter((text) => text.startsWith('console.')), verbose)
        .toEqual(['console.log decided A', 'console.warn warned']);
    }
  }, 120_000);

  it('records what a test file loaded before its first case apart from what each case called, and that every case finished', async () => {
    const loads = resolve(repository, 'packages/sense/test/fixtures/jest-loads');
    const inLoads = (path: string): string => `${relative(repository, loads)}/${path}`;
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-loads-'));
    temporary.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    await execute(
      process.execPath,
      [jest, '--config', resolve(loads, 'jest.config.mjs'), '--watchman=false'],
      {
        cwd: loads,
        env: {
          ...process.env,
          VARIANCE_AUTHORITY_COVERAGE: coverageFile,
          VARIANCE_AUTHORITY_JEST_CACHE: resolve(directory, 'cache'),
          VARIANCE_AUTHORITY_CACHE: directory,
        },
      },
    );

    // `distill --file` reads these three facts; without any one of them a Jest
    // record reads as unmeasured, or credits a case with an import's evaluation.
    const bytes = await readFile(coverageFile);
    const testFile = inLoads('test/dialog.case.ts');
    const coverage = decodeTestCoverage(bytes);
    expect(coverage.tests.map((test) => [test.file, test.complete])).toEqual([[testFile, true]]);
    const loadedBy = new Map(coverage.modules.map((module) =>
      [module.file, module.blocks.find((block) => block.kind === 'module')?.loadedBy]));
    for (const file of ['src/dialog.ts', 'src/editor.ts', 'src/fallback.ts', 'src/confirm.ts']) {
      expect(loadedBy.get(inLoads(file))).toEqual([testFile]);
    }

    const cases = decodeExecutionIndex(bytes);
    expect(cases.tests.map((test) => [test.id, test.stopped])).toEqual(expect.arrayContaining([
      [`${testFile} > opens`, false],
      [`${testFile} > confirms on click`, false],
      [`${testFile} > opens twice`, false],
    ]));
    const called = new Map(cases.modules.map((module) => [
      module.file,
      [...new Set(module.blocks
        .filter((block) => block.kind !== 'module')
        .flatMap((block) => block.crossings)
        .filter((crossing) => crossing.loaded !== true)
        .map((crossing) => cases.tests[crossing.test]!.id))].sort(),
    ]));
    expect(called.get(inLoads('src/confirm.ts'))).toEqual([`${testFile} > confirms on click`]);
    expect(called.get(inLoads('src/editor.ts')) ?? []).toEqual([]);
    expect(called.get(inLoads('src/fallback.ts')) ?? []).toEqual([]);

    // The test's own statement on line 7 is what reached every region `click` entered.
    const confirms = cases.tests.findIndex((test) => test.id === `${testFile} > confirms on click`);
    const lines = linesOf(openSetColumns(recordedCases(bytes))!.testLines, confirms)!;
    const module = cases.modules.findIndex((entry) => entry.file === inLoads('src/confirm.ts'));
    const reached = cases.modules[module]!.blocks.flatMap((block, at) =>
      block.crossings.some((crossing) => crossing.test === confirms && crossing.loaded !== true) ? [lineAt(lines, module, at)] : []);
    expect(reached.length).toBeGreaterThan(0);
    expect(new Set(reached.map((line) => JSON.stringify(line)))).toEqual(new Set([JSON.stringify({ line: 7, ambient: false })]));
  }, 120_000);
});
