import { resolve } from 'node:path';
import type { BrowserContext, Page, TestInfo } from '@playwright/test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVariance, type CreateVarianceOptions } from './direct.js';
import { inRoot } from './execution.fixture.js';
import { runOf } from './run.js';

/** A page that already carries the agent, in a context that takes a cookie. */
const page = {
  addInitScript: async () => {},
  evaluate: async () => true,
  context: () => ({ addCookies: async () => {}, on: () => {}, off: () => {} }) as unknown as BrowserContext,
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
      vi.stubEnv('TEST_WORKER_INDEX', '0');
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

  it('says so of a spec that hands over a description of its run', async () => {
    vi.resetModules();
    const { createVariance: fresh } = await import('./direct.js');
    await inRoot(async (root) => {
      vi.stubEnv('TEST_WORKER_INDEX', '0');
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
