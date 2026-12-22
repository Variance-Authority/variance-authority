import { resolve } from 'node:path';
import type { FullConfig, Suite, TestRun } from '@playwright/test/reporter';
import type { ChangeHops } from '@variance-authority/sense/selection-run';
import type { SuiteTimes } from '@variance-authority/sense/suites';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ExecutionReporter from './reporter.js';

// What the checkout holds is each case's to say: the times of a record, and how
// far each file is from a change.
const held = vi.hoisted(() => ({ times: undefined as unknown, hops: undefined as unknown }));
vi.mock('@variance-authority/sense/selection-run', async (original) => ({
  ...(await original<typeof import('@variance-authority/sense/selection-run')>()),
  orderingTimes: () => held.times,
  landingTimes: () => held.times,
  changeHops: async () => held.hops,
}));

const root = resolve('/checkout');
const recorded = async (): Promise<SuiteTimes> => ({ recording: 'coverage.bin', times: new Map([['a.spec.ts', 10], ['b.spec.ts', 300], ['c.spec.ts', 90]]) });
const nowhere: ChangeHops = () => undefined;

let told: string[];
beforeEach(() => {
  told = [];
  vi.spyOn(process.stderr, 'write').mockImplementation((line) => {
    told.push(String(line).trimEnd());
    return true;
  });
  held.times = recorded;
  held.hops = nowhere;
  return () => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  };
});

/** The files in the order one project's entries, the array Playwright makes its groups from, stand in after `preprocess`. */
async function started(files: readonly string[], current?: number): Promise<readonly string[]> {
  const rootSuite = { type: 'root', title: '', suites: [] as unknown[] };
  const project = {
    type: 'project', title: 'chromium', parent: rootSuite, suites: [] as { readonly title: string }[],
    project: () => ({ name: 'chromium', dependencies: [], teardown: undefined }),
    entries: () => project.suites,
  };
  project.suites = files.map((file) => ({ type: 'file', title: file, parent: project, location: { file: resolve(root, file), line: 0, column: 0 }, suites: [] }));
  rootSuite.suites.push(project);
  const excluded = new Set<unknown>();
  const testRun = { skipSharding: () => {}, exclude: (suite: unknown) => void excluded.add(suite) } as unknown as TestRun;
  const config = { shard: current === undefined ? null : { current, total: 2 }, version: '1.62.1' } as unknown as FullConfig;
  await new ExecutionReporter({ root, coverageFile: resolve(root, 'coverage.bin') }).preprocess({ config, suite: rootSuite as unknown as Suite, testRun });
  return project.suites.filter((file) => !excluded.has(file)).map((file) => file.title);
}

describe('the order Playwright starts a project\'s files in', () => {
  it('is the recorded times, longest first, when nothing says how near a file is', async () => {
    expect(await started(['a.spec.ts', 'b.spec.ts', 'c.spec.ts'])).toEqual(['b.spec.ts', 'c.spec.ts', 'a.spec.ts']);
    expect(told).toEqual(['variance-authority: files start longest first, by the times recorded at coverage.bin; none is within two imports of the change']);
  });

  it('is nearest the change first, the longest of each distance ahead', async () => {
    const hops = new Map([['a.spec.ts', 0], ['b.spec.ts', 4], ['c.spec.ts', 1]]);
    held.hops = (file: string) => hops.get(file);

    expect(await started(['a.spec.ts', 'b.spec.ts', 'c.spec.ts'])).toEqual(['c.spec.ts', 'a.spec.ts', 'b.spec.ts']);
  });

  it('is of the files a shard keeps', async () => {
    expect(await started(['a.spec.ts', 'b.spec.ts', 'c.spec.ts'], 1)).toEqual(['b.spec.ts']);
    expect(await started(['a.spec.ts', 'b.spec.ts', 'c.spec.ts'], 2)).toEqual(['c.spec.ts', 'a.spec.ts']);
  });

  it('is Playwright\'s own when no time is read', async () => {
    held.times = async () => ({ unread: 'nothing is recorded there' });

    expect(await started(['c.spec.ts', 'a.spec.ts', 'b.spec.ts'])).toEqual(['c.spec.ts', 'a.spec.ts', 'b.spec.ts']);
    expect(told).toEqual(["variance-authority: files start in the runner's own order; no times at the record: nothing is recorded there"]);
  });

  it('reads no record when no project runs two files, so there is nothing to order', async () => {
    held.times = () => Promise.reject(new Error('read'));

    expect(await started(['a.spec.ts'])).toEqual(['a.spec.ts']);
    expect(told).toEqual([]);
  });

  it.each([
    ['--ui', ['--ui'], {}],
    ['--ui-port', ['--ui-port=0'], {}],
    ['watch mode', [], { PWTEST_WATCH: '1' }],
    ['--list', ['--list'], {}],
    ['--shuffle', ['--shuffle=7'], {}],
  ])('is Playwright\'s own, with no line, under %s', async (_mode, flags, env) => {
    vi.spyOn(process, 'argv', 'get').mockReturnValue(['node', 'playwright', 'test', ...flags]);
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);

    expect(await started(['a.spec.ts', 'b.spec.ts', 'c.spec.ts'])).toEqual(['a.spec.ts', 'b.spec.ts', 'c.spec.ts']);
    expect(told).toEqual([]);
  });
});
