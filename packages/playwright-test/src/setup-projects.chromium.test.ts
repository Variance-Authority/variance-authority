import { afterAll, describe, expect, it } from 'vitest';
import { BROWSER_AVAILABLE, removeRuns } from './runs.fixture.js';
import { run } from './sharded-files.fixture.js';

// `main` depends on `auth`, which depends on `seed` and is torn down by `out`;
// `other` depends on nothing. Playwright decides what a dependency runs, so the
// real runner answers; nothing here opens a page, and the suite is the one that
// starts Playwright.

afterAll(removeRuns);

const FILES = { seed: 'seed.setup.ts', auth: 'auth.setup.ts', out: 'out.teardown.ts', main: 'main.spec.ts', other: 'other.spec.ts' };
type Project = keyof typeof FILES;

/** Every file but those of `kept`, as a selection names what it skips. */
const skipping = (kept: readonly Project[]) => (Object.keys(FILES) as Project[])
  .filter((project) => !kept.includes(project))
  .map((project) => `packages/playwright-test/test/fixtures/setup-projects/tests/${FILES[project]}`);

/** The projects that ran, in order, when the selection kept the files of `kept` alone. */
async function ranWith(kept: readonly Project[], args: readonly string[] = []) {
  const done = await run(args, { project: 'setup-projects', env: { FIXTURE_SKIP: JSON.stringify(skipping(kept)) } });
  expect(done.code, done.output).toBe(0);
  return [...new Set([...done.output.matchAll(/^\[\d+\/\d+\] \[(\w+)\]/gmu)].map((line) => line[1]))];
}

describe.runIf(BROWSER_AVAILABLE)('a selected Playwright run with setup projects', () => {
  it('runs what a kept spec depends on, though the selection skips those files', async () => {
    expect(await ranWith(['main'])).toEqual(['seed', 'auth', 'main', 'out']);
  }, 180_000);

  it('counts what the selection decided, and names the setup it runs besides', async () => {
    const { stderr } = await run([], { project: 'setup-projects', env: { FIXTURE_SKIP: JSON.stringify(skipping(['main'])) } });

    expect(stderr).toContain('variance-authority: selected 1 of 2\n');
    expect(stderr).toMatch(/left for Playwright to run as setup or teardown: \S+auth\.setup\.ts, \S+out\.teardown\.ts, \S+seed\.setup\.ts\n/);
  }, 180_000);

  it('runs no setup project when no kept spec depends on one', async () => {
    expect(await ranWith(['other'])).toEqual(['other']);
  }, 180_000);

  it('runs a setup file the change reaches, with what that setup needs, and no spec', async () => {
    expect(await ranWith(['auth'])).toEqual(['seed', 'auth', 'out']);
  }, 180_000);

  it('runs a setup file the change reaches behind a setup project it does not', async () => {
    expect(await ranWith(['seed'])).toEqual(['seed', 'auth', 'out']);
  }, 180_000);

  it('runs a teardown file the change reaches, with the setup it cleans up after', async () => {
    expect(await ranWith(['out'])).toEqual(['seed', 'auth', 'out']);
  }, 180_000);

  it('runs nothing, and passes, when the selection keeps no file', async () => {
    expect(await ranWith([])).toEqual([]);
  }, 180_000);

  it('runs a setup file the change reaches in one of two shards, though no shard is given a spec', async () => {
    const shards = await Promise.all(['1/2', '2/2'].map((shard) => ranWith(['seed'], ['--shard', shard])));
    expect(shards.sort((one, other) => one.length - other.length)).toEqual([[], ['seed', 'auth', 'out']]);
  }, 180_000);

  it('runs a setup project in the one shard that keeps the spec depending on it', async () => {
    const shards = await Promise.all(['1/2', '2/2'].map((shard) => ranWith(['main', 'other'], ['--shard', shard])));
    expect(shards.sort((one, other) => one.length - other.length)).toEqual([['other'], ['seed', 'auth', 'main', 'out']]);
  }, 180_000);
});
