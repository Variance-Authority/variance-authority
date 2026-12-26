import { readFile } from 'node:fs/promises';
import { decodeTestCoverage } from '@variance-authority/sense/coverage';
import { decodeExecutionIndex } from '@variance-authority/sense/execution';
import { openTestCoverage } from '@variance-authority/sense/record';
import { fileTimes } from '@variance-authority/sense/recorded';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BROWSER_AVAILABLE, removeRuns } from './runs.fixture.js';
import { passing, run, type Run } from './sharded-files.fixture.js';

// A spec run whole, then a run that reached only one of its cases, over real
// Playwright. An edit of the module only the other case enters must still find
// that case, so the later run may not retire what the whole run recorded.

if (!BROWSER_AVAILABLE) console.warn('\npackages/playwright-test partial spec: skipped.\n  no browser — npx playwright install chromium\n');

const PROJECT = 'partial-spec';
const at = (file: string) => `packages/playwright-test/test/fixtures/${PROJECT}/${file}`;
const CART = at('tests/cart.spec.ts');
const DIRECT = at('tests/direct.spec.ts');
const KILLED = at('tests/killed.spec.ts');
const NARROW = at('tests/narrow.spec.ts');
const SERIAL = at('tests/serial.spec.ts');

/** The modules a record says a spec enters. */
const entered = (modules: ReturnType<typeof decodeTestCoverage>['modules'], spec: string) =>
  modules.filter((module) => module.blocks.some((block) => block.testFiles.includes(spec))).map((module) => module.file).sort();

/**
 * What the record says of `cart.spec.ts`: whether it was recorded whole, its
 * cases, the modules that name it, and whether its time still counts `removes`,
 * which waits half a second; a partial run times `adds` anew, so the sum moves.
 */
async function cart({ coverageFile }: Run) {
  const bytes = await readFile(coverageFile);
  const { tests, modules } = decodeTestCoverage(bytes);
  const spent = new Map(fileTimes(openTestCoverage(bytes))).get(CART);
  return {
    whole: tests.find((test) => test.file === CART)?.complete,
    cases: decodeExecutionIndex(bytes).tests.filter((test) => test.file === CART).map((test) => test.name).sort(),
    enters: entered(modules, CART),
    timesRemoves: spent! >= 500,
  };
}

/** Whether a record holds a spec whole, and the modules it says the spec enters. */
async function held({ coverageFile }: Run, spec: string) {
  const { tests, modules } = decodeTestCoverage(await readFile(coverageFile));
  return { whole: tests.find((test) => test.file === spec)?.complete, enters: entered(modules, spec) };
}

const EVERYTHING = { cases: ['adds', 'removes'], enters: [at('src/adding.ts'), at('src/removing.ts')], timesRemoves: true };

describe.runIf(BROWSER_AVAILABLE)('a Playwright run that reached part of a spec', () => {
  let whole: Run;

  beforeAll(async () => {
    whole = await passing([], { project: PROJECT });
  }, 180_000);
  afterAll(removeRuns);

  it('starts from a spec recorded whole, a case its own text skips included', async () => {
    expect(await cart(whole)).toEqual({ whole: true, ...EVERYTHING });
  });

  it('keeps the cases, the reach and the time of the last whole run under `--grep`', async () => {
    const part = await passing(['--grep', 'adds'], { recorded: whole.coverageFile, project: PROJECT });

    expect(await cart(part)).toEqual({ whole: false, ...EVERYTHING });
  }, 180_000);

  it('keeps them when `--max-failures` stopped the run before the spec ended', async () => {
    const part = await run(['cart.spec.ts', 'stops.spec.ts', '--max-failures', '1'], { recorded: whole.coverageFile, env: { FIXTURE_FAIL: '1' }, project: PROJECT });

    expect(part.output).toContain('asked to fail');
    expect(part.output).not.toContain('removes');
    expect(await cart(part)).toEqual({ whole: false, ...EVERYTHING });
  }, 180_000);

  it('is whole again after a run that reached every case', async () => {
    const part = await passing(['--grep', 'adds'], { recorded: whole.coverageFile, project: PROJECT });
    const again = await passing([], { recorded: part.coverageFile, project: PROJECT });

    expect(await cart(again)).toEqual({ whole: true, ...EVERYTHING });
  }, 180_000);

  it('keeps a case that passed in a worker that died before handing it over', async () => {
    const part = await run(['killed.spec.ts', '--retries', '1'], { recorded: whole.coverageFile, env: { FIXTURE_KILL: '1' }, project: PROJECT });

    expect(part.code, part.output).toBe(0);
    expect(await held(part, KILLED)).toEqual({ whole: false, enters: EVERYTHING.enters });
  }, 180_000);

  it('keeps the cases of a project that `--project` left out', async () => {
    const env = { FIXTURE_PROJECTS: '1' };
    const all = await run(['narrow.spec.ts'], { env, project: PROJECT });
    expect(await held(all, NARROW)).toEqual({ whole: true, enters: EVERYTHING.enters });

    const part = await run(['narrow.spec.ts', '--project', 'desktop'], { recorded: all.coverageFile, env, project: PROJECT });
    expect(await held(part, NARROW)).toEqual({ whole: false, enters: EVERYTHING.enters });
  }, 180_000);

  it('keeps the case a project did not run when the projects ran every test between them', async () => {
    const env = { FIXTURE_PROJECTS: '1' };
    const all = await run(['narrow.spec.ts'], { env, project: PROJECT });
    expect(await held(all, NARROW)).toEqual({ whole: true, enters: EVERYTHING.enters });

    const part = await run(['narrow.spec.ts', '--grep', 'desktop .* folds|mobile .* rests'], { recorded: all.coverageFile, env, project: PROJECT });
    expect(part.code, part.output).toBe(0);
    expect(await held(part, NARROW)).toEqual({ whole: false, enters: EVERYTHING.enters });
  }, 180_000);

  it.each([
    { recorder: 'the reporter', args: [] },
    { recorder: 'a worker with no reporter', args: ['--reporter', 'line'] },
  ])('keeps the case Playwright skipped because the one before it failed, recorded by $recorder', async ({ args }) => {
    const all = await run(['serial.spec.ts', ...args], { project: PROJECT });
    expect(await held(all, SERIAL)).toEqual({ whole: true, enters: EVERYTHING.enters });

    const part = await run(['serial.spec.ts', ...args], { recorded: all.coverageFile, env: { FIXTURE_FAIL: '1' }, project: PROJECT });
    expect(part.output).toMatch(/1 failed[\s\S]*1 did not run/u);
    expect(await held(part, SERIAL)).toEqual({ whole: false, enters: EVERYTHING.enters });
  }, 180_000);

  it('keeps what a spec of the additive helper entered when `--project` left a project out and another spec has cases', async () => {
    const env = { FIXTURE_PROJECTS: '1' };
    const all = await run(['direct.spec.ts', 'narrow.spec.ts'], { env, project: PROJECT });
    expect(await held(all, DIRECT)).toEqual({ whole: true, enters: EVERYTHING.enters });

    const part = await run(['direct.spec.ts', '--project', 'desktop'], { recorded: all.coverageFile, env, project: PROJECT });
    expect(await held(part, DIRECT)).toEqual({ whole: false, enters: EVERYTHING.enters });
  }, 180_000);

  it('counts a spec the additive helper records the same way', async () => {
    const all = await run(['direct.spec.ts'], { project: PROJECT });
    expect(await held(all, DIRECT)).toEqual({ whole: true, enters: EVERYTHING.enters });

    const part = await run(['direct.spec.ts', '--grep', 'observes adding'], { recorded: all.coverageFile, project: PROJECT });
    expect(await held(part, DIRECT)).toEqual({ whole: false, enters: EVERYTHING.enters });
  }, 180_000);
});
