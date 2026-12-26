import { readTestCoverage, type CoverageTest } from '@variance-authority/sense/coverage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BROWSER_AVAILABLE, removeRuns } from './runs.fixture.js';
import { passing } from './sharded-files.fixture.js';

// The Node programs each spec started, over real Playwright. One worker takes
// the specs in turn, so nothing but the running test says whose a start is.

if (!BROWSER_AVAILABLE) console.warn('\npackages/playwright-test started programs: skipped.\n  no browser — npx playwright install chromium\n');

const at = (file: string) => `packages/playwright-test/test/fixtures/started/${file}`;
const programs = (...names: readonly string[]) => names.map((name) => at(`programs/${name}.mjs`));

/** Each recorded spec's programs, each once, or its answer where that is no list. */
async function recorded(args: readonly string[]): Promise<{ readonly started: Record<string, unknown>; readonly tests: readonly CoverageTest[] }> {
  const { tests } = await readTestCoverage((await passing(args, { project: 'started' })).coverageFile);
  return {
    tests,
    started: Object.fromEntries(tests.map(({ file, startedPrograms: held }) => [
      file.replace(at('tests/'), '').replace('.spec.ts', ''),
      typeof held === 'object' ? [...new Set(held.map(({ program }) => program))].sort() : held,
    ])),
  };
}

/** What `spec` started in a run of nothing else, so in no worker another spec started a program in. */
const alone = async (spec: string, ...args: readonly string[]): Promise<unknown> => (await recorded([...args, spec])).started[spec];

describe.runIf(BROWSER_AVAILABLE)('the Node programs a Playwright spec started, in the record', () => {
  let started: Record<string, unknown>;

  beforeAll(async () => {
    ({ started } = await recorded([]));
  }, 180_000);
  afterAll(removeRuns);

  it('holds what its top level, its hooks and its tests started, by the module that asked', async () => {
    const { started: only, tests } = await recorded(['b-starts']);
    expect(only['b-starts']).toEqual(programs('after', 'before', 'during', 'loaded'));
    const { startedPrograms } = tests.find(({ file }) => file === at('tests/b-starts.spec.ts'))!;
    expect(new Set((startedPrograms as readonly { caller: string }[]).map(({ caller }) => caller))).toEqual(new Set([at('src/start.ts')]));
  }, 180_000);

  it('gives a spec what its worker started for the others, since they may share a fixture or a module', async () => {
    const { started: shared } = await recorded(['a-none', 'b-starts', 'c-last']);
    expect(shared).toEqual(Object.fromEntries(['a-none', 'b-starts', 'c-last'].map((spec) => [spec, programs('after', 'before', 'during', 'loaded')])));
  }, 180_000);

  it('holds what a test started while a session of the additive helper was open', async () => {
    expect(await alone('d-helper')).toEqual(programs('helper'));
  }, 180_000);

  it('says nobody watched a spec that any test ran without the fixture, whatever the others saw', () => {
    expect(started).toMatchObject({ 'e-off': undefined, 'f-late': undefined, 'g-both': undefined, 'h-mixed': undefined });
    expect(Object.keys(started)).toEqual(expect.arrayContaining(['e-off', 'f-late', 'g-both', 'h-mixed']));
  });

  it('holds a start of a project that opened no page', async () => {
    expect(await alone('i-second')).toEqual(programs('during'));
  }, 180_000);

  it('holds a start of an attempt that failed before its page', async () => {
    expect(await alone('j-retried')).toEqual(programs('during'));
  }, 180_000);

  it('holds a start of a worker that opened no page', async () => {
    expect(await alone('k-parallel', '--workers', '2')).toEqual(programs('during'));
  }, 180_000);

  it('holds a start made as a worker fixture is torn down, after the recorder', async () => {
    expect(await alone('l-teardown')).toEqual(programs('late'));
  }, 180_000);

  it('gives a start its worker made at its end to every spec the worker ran', async () => {
    const { started: shared } = await recorded(['s-first', 't-second']);
    expect(shared).toEqual({ 's-first': programs('late'), 't-second': programs('late') });
  }, 180_000);

  it('gives a start to the spec that ran, where the test before it was declared in another file', async () => {
    expect(await alone('r-common')).toEqual(programs('after'));
  }, 180_000);

  // Alone, since a crash also loses the evidence of every spec its worker ran before.
  it.each(['m-crashed', 'o-skip-then-crash', 'u-built'])('says nobody watched a spec that lost a worker, whether or not another test of it answered: %s', async (spec) => {
    expect((await recorded([spec])).started).toStrictEqual({ [spec]: undefined });
  }, 180_000);

  it('says nobody watched a spec with a test that ran, skipped itself and gave no answer', async () => {
    expect((await recorded(['p-skip-unwatched', 'q-skip-in-hook'])).started).toStrictEqual({ 'p-skip-unwatched': undefined, 'q-skip-in-hook': undefined });
  }, 180_000);

  it('says a spec started nothing where a test of it was skipped by its text', async () => {
    expect(await alone('n-skipped')).toEqual([]);
  }, 180_000);
});
