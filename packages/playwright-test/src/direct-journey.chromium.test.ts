import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type TestInfo } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JOURNEY_COOKIE } from '@variance-authority/wire';
import { CHROMIUM_RASTER_ARGS, createVariance } from './index.js';

const available = existsSync(chromium.executablePath());
if (!available) {
  console.warn(
    '\npackages/playwright-test: skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

const within = {
  file: import.meta.filename,
  titlePath: ['direct journey', 'cart'],
  config: { updateSnapshots: 'none' },
  project: { use: {} },
} as unknown as TestInfo;

let browser: Browser | undefined;
let baselines = '';

beforeAll(async () => {
  if (!available) return;
  baselines = await mkdtemp(join(tmpdir(), 'variance-direct-journey-'));
  browser = await chromium.launch({ headless: true, args: [...CHROMIUM_RASTER_ARGS] });
});

afterAll(async () => {
  await browser?.close();
  if (baselines !== '') await rm(baselines, { recursive: true, force: true });
});

(available ? describe : describe.skip)('the journey `createVariance` puts on a page', () => {
  it('leaves none in a state the test saves, nor on the page once the session closes', async () => {
    // A context of its own: what is asserted is the whole of its jar.
    const context = await browser!.newContext();
    const names = async () => (await context.cookies()).map(({ name }) => name);
    try {
      const url = 'http://shop.test';
      await context.addCookies([{ name: 'session', value: 'signed-in', url }]);
      let sent = '';
      await context.route(`${url}/**`, async (route) => {
        sent = (await route.request().allHeaders())['cookie'] ?? '';
        await route.fulfill({ contentType: 'text/html', body: '<main></main>' });
      });
      const own = await context.newPage();
      const session = await createVariance(own, within, {
        baselines,
        tests: { heads: ['pricing'], origin: url, root: baselines, coverageFile: join(baselines, 'coverage.bin') },
        materialization: { kind: 'in-place', browser: { headless: true, launchArgs: CHROMIUM_RASTER_ARGS } },
      });
      try {
        expect((await context.storageState()).cookies.map(({ name }) => name)).toEqual(['session']);
        await own.goto(url);
        expect(sent).toContain(JOURNEY_COOKIE);
      } finally {
        await session.close();
      }
      await own.goto(url);
      expect(sent).toBe('session=signed-in');
      expect(await names()).toEqual(['session']);
    } finally {
      await context.close();
    }
  });
});
