// compass: variance-authority.reach.crossings
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { viewOutput } from './view-command.js';
import { unevenWorkspace } from './view-tests.fixture.js';

/** What the page over every recorded suite shows of a file only the second suite entered, read in a browser. */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/cli view over every suite in a browser: skipped.\n  no browser — npx playwright install chromium\n',
  );
}

/** `unit` enters none of it; only `e2e` does. */
const APP = 'packages/app/src/index.ts';

let browser: Browser;
let page: Page;

// The written file is its own document, read as a person opens it from disk: the document is the subject, and every test shares the one page.
beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-every-cache-')));
  const path = (await viewOutput({ command: 'view' }, await unevenWorkspace())).out.trim();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`file://${path}`);
  await page.locator('body[data-opened="yes"]').waitFor();
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await browser?.close();
});

const open = (hash: string): Promise<unknown> => page.evaluate((to) => (location.hash = to), hash);

describe.runIf(BROWSER_AVAILABLE)('the page over every recorded suite, in a browser', () => {
  it('opens on the figures of both suites, each named with its share', async () => {
    await open('#');
    const suites = page.locator('.overview-scope');
    await suites.waitFor();
    expect(await suites.locator('.overview-figure').textContent()).toBe('2');
    const lines = await suites.locator('li').allTextContents();
    expect(lines).toEqual([expect.stringMatching(/^unit: 2 cases in 2 test files.*%$/u), expect.stringMatching(/^e2e: 1 case in 1 test file.*%$/u)]);
  });

  it('colours a package only the second suite entered on the Map', async () => {
    await open('#map');
    await page.locator('.colour button', { hasText: 'what tests entered' }).click();
    const bucket = (name: string) => page.locator(`svg.map a.package[data-key="@t/${name}"]`).getAttribute('data-bucket');
    expect(await Promise.all(['app', 'kit'].map(bucket))).toEqual(['over 75%', 'over 75%']);
  });

  it('holds that package in Run evidence, and its file says which suite entered it', async () => {
    await open('#evidence-folder/coverage%2Fpackages%2Fapp%2Fsrc');
    await page.getByText('For every recorded suite together').waitFor();
    expect(await page.locator('main').textContent()).toContain(APP);
    await open(`#module/${encodeURIComponent(APP)}`);
    await page.getByText('variance view --suite e2e').waitFor();
    expect(await page.getByText('variance view --suite unit').count()).toBe(0);
  });
});
