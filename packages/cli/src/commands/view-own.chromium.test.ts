// compass: variance-authority.reach.crossings
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { viewOutput } from './view-command.js';
import { unevenWorkspace } from './view-tests.fixture.js';

/** What the page over every recorded suite says: of each package's own tests on its Map, and of code only one suite entered. */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/cli view own tests in a browser: skipped.\n  no browser — npx playwright install chromium\n',
  );
}

let browser: Browser;
let page: Page;

// The written file is its own document, read as a person opens it from disk: the document is the subject, and every test shares the one page.
beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-own-cache-')));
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

const go = (hash: string): Promise<unknown> => page.evaluate((to) => (location.hash = to), hash);
const open = async (hash: string): Promise<void> => {
  await go(hash);
  await page.locator('svg.map').first().waitFor();
};
const colour = (by: string) => page.locator('.colour button', { hasText: by }).first().click();
const rows = (label: string): Promise<string[][]> =>
  page.locator('section.part', { has: page.locator('h2', { hasText: label }) }).locator('.body .row').evaluateAll((held) => held.map((row) => [...row.querySelectorAll('.cell')].map((cell) => cell.textContent!)));
/** How many lines the marks draw. */
const marks = (): Promise<number> => page.locator('svg.map path.mark').evaluateAll((held) => held.reduce((sum, path) => sum + path.getAttribute('d')!.match(/M/gu)!.length, 0));

describe.runIf(BROWSER_AVAILABLE)('what own tests entered, on the Map in a browser', () => {
  it('colours a package by its own tests alone, and draws one nothing recorded apart', async () => {
    await open('#map');
    await colour('own tests');
    const bucket = (name: string) => page.locator(`svg.map a.package[data-key="@t/${name}"]`).getAttribute('data-bucket');
    expect(await Promise.all(['kit', 'app', 'core', 'lone', 'bare', 'aside'].map(bucket))).toEqual(['over 75%', 'over 75%', '26–50%', 'none entered by its own tests', 'nothing recorded', 'recorded, not counted']);
    expect(await page.locator('.atlas .hint').textContent()).toContain('entered is not checked');
  });

  it('marks the imports that lead to a less-tested package while it colours by them, and counts them', async () => {
    await open('#map');
    await colour('own tests');
    expect(await marks()).toBe(2);
    expect(await page.locator('svg.map path.mark:not(.s4)').count()).toBe(0);
    expect(await page.locator('.legend li', { hasText: 'less-tested' }).locator('b').textContent()).toBe('2');
    await colour('layer');
    expect(await marks()).toBe(0);
  });

  it('splits a box by the grades of its functions, names no median for it, and draws one nothing is recorded under hollow', async () => {
    await open('#map');
    await colour('grade');
    const box = (name: string) => page.locator(`svg.map a.package[data-key="@t/${name}"]`);
    expect(await Promise.all(['kit', 'core', 'bare'].map((name) => box(name).getAttribute('data-bucket')))).toEqual(['C', 'C', 'nothing recorded']);
    expect(await box('lone').getAttribute('data-bucket')).toBe('F');
    expect(await box('bare').getAttribute('class')).toContain('hollow');
    expect(await box('lone').locator('title').textContent()).not.toMatch(/median|%/u);
    expect(await page.locator('.atlas .hint').textContent()).toContain('A grade from F to C is what tests entered, not what they check');
  });

  it('lists those imports under the picture', async () => {
    await open('#map');
    expect(await rows('Imports of a less-tested package')).toEqual([['@t/app', '100', '@t/core', '50', '50'], ['@t/kit', '100', '@t/core', '50', '50']]);
  });

  it('names on a package the less-tested packages it imports and the better-tested ones that import it', async () => {
    await open('#package/%40t%2Fkit');
    await page.locator('h1.title', { hasText: '@t/kit' }).waitFor();
    expect(await rows('Less-tested packages it imports')).toEqual([['@t/core', '50', '50']]);
    expect(await rows('Better-tested packages that import it')).toEqual([]);
    await open('#package/%40t%2Fcore');
    await page.locator('h1.title', { hasText: '@t/core' }).waitFor();
    expect(await rows('Better-tested packages that import it')).toEqual([['@t/app', '100', '50'], ['@t/kit', '100', '50']]);
    expect(await page.locator('dl.facts').textContent()).toContain('its own tests entered50% of 4 regions');
    expect(await page.locator('dl.facts').textContent()).toContain('any test entered100% of 4 regions');
    await open('#package/%40t%2Faside');
    await page.locator('h1.title', { hasText: '@t/aside' }).waitFor();
    expect(await page.locator('dl.facts').textContent()).toContain('its own tests enterednot counted: the workspaces of package.json do not name it');
  });
});

/** `unit` enters none of it; only `e2e` does. */
const APP = 'packages/app/src/index.ts';

describe.runIf(BROWSER_AVAILABLE)('the page over every recorded suite, in a browser', () => {
  it('opens on the figures of both suites, each named with its share', async () => {
    await go('#');
    const suites = page.locator('.overview-scope');
    await suites.waitFor();
    expect(await suites.locator('.overview-figure').textContent()).toBe('2');
    const lines = await suites.locator('li').allTextContents();
    expect(lines).toEqual([expect.stringMatching(/^unit: 2 cases in 2 test files.*%$/u), expect.stringMatching(/^e2e: 1 case in 1 test file.*%$/u)]);
  });

  it('colours a package only the second suite entered on the Map', async () => {
    await go('#map');
    await page.locator('.colour button', { hasText: 'what tests entered' }).click();
    const bucket = (name: string) => page.locator(`svg.map a.package[data-key="@t/${name}"]`).getAttribute('data-bucket');
    expect(await Promise.all(['app', 'kit'].map(bucket))).toEqual(['over 75%', 'over 75%']);
  });

  it('holds that package in Run evidence, and its file says which suite entered it', async () => {
    await go('#evidence-folder/coverage%2Fpackages%2Fapp%2Fsrc');
    await page.getByText('For every recorded suite together').waitFor();
    expect(await page.locator('main').textContent()).toContain(APP);
    await go(`#module/${encodeURIComponent(APP)}`);
    await page.getByText('variance view --suite e2e').waitFor();
    expect(await page.getByText('variance view --suite unit').count()).toBe(0);
  });
});
