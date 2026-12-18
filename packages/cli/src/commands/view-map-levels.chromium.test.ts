// compass: variance-authority.reach.crossings
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { viewOutput } from './view-command.js';
import { crowded, mappedWorkspace, recordWorkspace } from './view-map.fixture.js';

/** The levels of the Map: a checkout too large for one picture as areas, an area as packages, a package as folders. */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/cli view map levels in a browser: skipped.\n  no browser — npx playwright install chromium\n',
  );
}

let browser: Browser;
let page: Page;

beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-levels-cache-')));
  // The written file is the subject, opened from disk as a person opens it, so no page is shared; all tests here read this one.
  browser = await chromium.launch();
  const root = await mappedWorkspace(crowded());
  recordWorkspace(root);
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`file://${(await viewOutput({ command: 'view' }, root)).out.trim()}`);
  await page.locator('body[data-opened="yes"]').waitFor();
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await browser?.close();
});

const open = async (hash: string): Promise<void> => {
  await page.evaluate((to) => (location.hash = to), hash);
  await page.locator('svg.map').first().waitFor();
};
const names = (selector: string): Promise<string[]> => page.locator(selector).evaluateAll((nodes) => nodes.map((held) => held.querySelector('.name')!.textContent!));
const title = (text: string) => page.locator('h1.title', { hasText: text }).waitFor();
const rows = (label: string) => page.locator('section.part', { has: page.locator('h2', { hasText: label }) }).locator('.body .row').evaluateAll((held) => held.map((row) => [...row.querySelectorAll('.cell')].map((cell) => cell.textContent)));

describe.runIf(BROWSER_AVAILABLE)('a checkout of more packages than one picture holds', () => {
  it('is drawn as its areas, with a line where packages of one import packages of another', async () => {
    await open('#map');
    const areas = await names('svg.map a.area');
    for (const family of ['ink', 'sea', 'yew']) expect(areas.filter((name) => name.includes(family))).toHaveLength(1);
    expect(await page.locator('svg.map a.box').count()).toBeLessThan(20);
    expect((await page.locator('svg.map path.takes').evaluateAll((paths) => paths.map((path) => path.getAttribute('d')!).join(''))).match(/M/gu)).toHaveLength(1);
  });

  it('opens an area on its packages, and says how many pairs of packages stand behind a line', async () => {
    await open('#map');
    await page.locator('svg.map a.area', { hasText: 'sea' }).click();
    await title('sea');
    expect(await page.locator('svg.map a.package').count()).toBe(10);
    expect((await rows('Takes')).map(([name, count]) => [name!.includes('ink'), count])).toEqual([[true, '1']]);
    await page.locator('nav.trail a', { hasText: 'Map' }).click();
    await page.locator('svg.map a.area').first().waitFor();
  });

  it('finds a package inside an area and opens it with its cross-area imports', async () => {
    await open('#map');
    await page.locator('input.find').fill('sea-9');
    expect(await page.locator('svg.map a.box:not(.off)').count()).toBe(1);
    await page.locator('.found a', { hasText: '@t/sea-9' }).click();
    await title('@t/sea-9');
    expect(await page.locator('svg.map a[aria-current="true"]').getAttribute('data-key')).toBe('@t/sea-9');
    expect(await page.locator('nav.trail a', { hasText: 'sea' }).count()).toBe(1);
    // The search ends where it led: all the selected package's imports are lit.
    const lit = page.locator('svg.map a.package:not(.off)');
    expect(await lit.count()).toBe(11);
    expect(await page.locator('svg.map a.package:not(.off)[data-key="@t/ink-9"]').count()).toBe(1);
    expect(await page.locator('input.find').first().inputValue()).toBe('');
  });

  it('opens a package on its folders, each above the folders it takes, and a folder on its recorded files', async () => {
    await open('#package/%40t%2Fkit');
    const folders = page.locator('svg.map', { has: page.locator('a.folder') });
    const tops = await folders.locator('a.folder').evaluateAll((nodes) => nodes.map((held) => [held.querySelector('.name')!.textContent!, held.getBoundingClientRect().top] as const).sort((a, b) => a[1] - b[1]).map(([name]) => name));
    expect(tops.filter((name) => name !== 'src/')).toEqual(['src/view/', 'src/model/', 'src/deep/down/']);
    await folders.locator('a.folder', { has: page.locator('.name', { hasText: /^src\/$/u }) }).click();
    await title('packages/kit/src');
    expect((await rows('Recorded files')).map(([file]) => file)).toEqual(['packages/kit/src/index.ts']);
  });

  it('says so for an area the map does not hold', async () => {
    await page.evaluate(() => (location.hash = '#area/99'));
    await page.locator('main p.empty', { hasText: 'area/99' }).waitFor();
  });
});
