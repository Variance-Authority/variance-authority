import { resolve } from 'node:path';
import type { BrowserContext, Locator, Page, TestInfo } from '@playwright/test';
import { readTestCoverage } from '@variance-authority/sense/coverage';
import { closeStage, foldStage, openStage } from '@variance-authority/sense/journal';
import { channelTo } from '@variance-authority/wire';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { createVariance, type CreateVarianceOptions } from './direct.js';
import { INSTRUMENTATION, inRoot, instrumented, pageReporting } from './execution.fixture.js';
import { AGENT } from './page-agent.js';
import { runOf, type VarianceRun } from './run.js';

// These sessions record what the page entered; comparing a picture needs a browser.
vi.mock('./fixture.js', async (original) => ({ ...await original<typeof import('./fixture.js')>(), observeLocator: async () => ({}) }));

// The runner says how many tests the spec of a `counted` attempt declares: one.
vi.mock('./preconditions.js', async (original) => {
  const real = await original<typeof import('./preconditions.js')>();
  return { ...real, enterDescribes: async (info: TestInfo) => info.testId === 'counted' ? 1 : await real.enterDescribes(info) };
});

/** A page that already carries the agent, in a context that takes a cookie. */
const page = {
  addInitScript: async () => {},
  evaluate: async () => true,
  context: () => ({ pages: () => [], addCookies: async () => {}, on: () => {}, off: () => {} }) as unknown as BrowserContext,
} as unknown as Page;

/** A worker's `TestInfo` from a Playwright whose load of the file cannot be found. */
const unread = (root: string): TestInfo =>
  ({
    file: resolve(root, 'tests/checkout.spec.ts'),
    testId: 'checkout-1',
    titlePath: ['checkout.spec.ts', 'buys'],
    retry: 0,
    project: { name: '', use: {} },
    config: { rootDir: root, updateSnapshots: 'missing', projects: [{ name: '' }] },
  }) as unknown as TestInfo;

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('a `createVariance` session in a spec whose tests cannot be counted', () => {
  it('says once, for the whole worker, that the spec runs every time', async () => {
    await inRoot(async (root) => {
      vi.stubEnv('VARIANCE_AUTHORITY_CACHE', resolve(root, 'cache'));
      const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
      const options: CreateVarianceOptions = {
        bundle: '',
        baselines: resolve(root, 'baselines'),
        materialization: { kind: 'in-place' },
        tests: { root, coverageFile: resolve(root, 'coverage.bin') },
      };

      for (let test = 0; test < 2; test += 1) await (await createVariance(page, unread(root), options)).close();

      expect(said.mock.calls.map(([text]) => String(text)).filter((text) => text.includes('runs every time'))).toEqual([
        expect.stringMatching(/^variance-authority: a spec that calls createVariance\(\) runs every time — .*Playwright \S+ has no TestInfo\./),
      ]);
    });
  });

  it('starts and closes for a run that names its spec and records nothing', async () => {
    await inRoot(async (root) => {
      const variance = await createVariance(page, { owner: 'tests/checkout.spec.ts' }, {
        bundle: '',
        baselines: resolve(root, 'baselines'),
        materialization: { kind: 'in-place' },
      });
      await variance.close();
    });
  });

  it('says so of a spec that hands over a description of its run', async () => {
    vi.resetModules();
    const { createVariance: fresh } = await import('./direct.js');
    await inRoot(async (root) => {
      vi.stubEnv('VARIANCE_AUTHORITY_CACHE', resolve(root, 'cache'));
      const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

      await (await fresh(page, { ...runOf(unread(root)), accepting: false }, {
        bundle: '',
        baselines: resolve(root, 'baselines'),
        materialization: { kind: 'in-place' },
        tests: { root, coverageFile: resolve(root, 'coverage.bin') },
      })).close();

      expect(said.mock.calls.map(([text]) => String(text))).toContainEqual(
        expect.stringMatching(/runs every time — it was not given Playwright's `testInfo`/),
      );
    });
  });
});

describe('a `createVariance` session that records nothing', () => {
  it.each([
    ['a description of the run', runOf],
    ['a `testInfo`', (info: TestInfo) => info],
  ])('observes, given %s', async (_, given) => {
    await inRoot(async (root) => {
      const variance = await createVariance(page, given(unread(root)), {
        bundle: '',
        baselines: resolve(root, 'baselines'),
        materialization: { kind: 'in-place' },
      });

      await expect(variance.observe({} as Locator)).resolves.toEqual({});
      await variance.close();
    });
  });
});

describe('a `createVariance` session that no reporter folds', () => {
  /** One session of `within`, on a page that enters the regions `hits` of the module `id` before it observes. */
  async function session(root: string, within: VarianceRun | TestInfo, { cacheRoot, id }: { readonly cacheRoot: string; readonly id: string }, hits: readonly number[]): Promise<void> {
    const drained = pageReporting({ instrumentation: INSTRUMENTATION, modules: [{ id, hits: [...hits], shared: [] }] });
    const entered = {
      ...page,
      evaluate: async (read: () => unknown, global?: unknown) => global === AGENT ? true : drained.evaluate(read),
    } as unknown as Page;
    const variance = await createVariance(entered, within, {
      bundle: '',
      baselines: resolve(root, 'baselines'),
      materialization: { kind: 'in-place' },
      tests: { root, cacheRoot, coverageFile: resolve(root, 'coverage.bin') },
    });
    await variance.observe({} as Locator);
    await variance.close();
  }

  it('names the spec of a `testInfo` from the root of the repository, as every other recording does', async () => {
    await inRoot(async (root) => {
      vi.spyOn(process.stderr, 'write').mockReturnValue(true);
      await session(root, unread(root), await instrumented(root), [0]);

      expect((await readTestCoverage(resolve(root, 'coverage.bin'))).tests.map(({ file }) => file)).toEqual(['tests/checkout.spec.ts']);
    });
  });

  it.each([
    ['a description of the run', runOf],
    ["the `testInfo` of the spec's only test", (info: TestInfo) => ({ ...info, testId: 'counted' })],
  ])('keeps what an earlier session of the same spec entered, given %s', async (_, given) => {
    await inRoot(async (root) => {
      vi.spyOn(process.stderr, 'write').mockReturnValue(true);
      const built = await instrumented(root);
      await session(root, given(unread(root)), built, [0]);
      await session(root, given(unread(root)), built, [1]);

      const { modules, tests } = await readTestCoverage(resolve(root, 'coverage.bin'));
      expect(modules.flatMap(({ blocks }) => blocks.map(({ testFiles }) => testFiles.length))).toEqual([1, 1]);
      expect(tests).toMatchObject([{ complete: false }]);
    });
  });
});

describe('a `createVariance` session a reporter folds', () => {
  it.each([
    ['whole while its page keeps the journey', false, true],
    ['not whole once its page dropped the journey', true, false],
  ])('stages its spec as %s', async (_, drops, complete) => {
    await inRoot(async (root) => {
      const stage = resolve(root, 'stage');
      openStage(stage);
      onTestFinished(() => closeStage(stage));
      const { cacheRoot, id } = await instrumented(root);
      const drained = pageReporting({ instrumentation: INSTRUMENTATION, modules: [{ id, hits: [0], shared: [] }] });
      const jar: { name: string; value: string }[] = [];
      const context = { pages: () => [], addCookies: async (cookies: typeof jar) => void jar.push(...cookies), cookies: async () => [...jar], on: () => {}, off: () => {} };
      const carrying = {
        ...page,
        evaluate: async (read: () => unknown, global?: unknown) => global === AGENT ? true : drained.evaluate(read),
        context: () => context,
      } as unknown as Page;
      const variance = await createVariance(carrying, { ...unread(root), testId: 'counted' }, {
        bundle: '',
        baselines: resolve(root, 'baselines'),
        materialization: { kind: 'in-place' },
        tests: { root, cacheRoot, coverageFile: resolve(root, 'coverage.bin'), heads: ['api'], origin: 'http://shop.test' },
      });
      const [journey, home] = jar;
      await channelTo(new URL(home!.value).origin, journey!.value)!.deliver('journeys', {
        version: 1, instrumentation: INSTRUMENTATION, head: 'api', scope: 'journey', opened: 1, settled: 1, modules: [],
      });
      await variance.observe({} as Locator);
      if (drops) jar.length = 0;
      await variance.close();

      expect((await foldStage(stage)).subjects.map((subject) => subject.complete)).toEqual([complete]);
    });
  });
});
