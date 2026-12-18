// compass: variance-authority.reach.crossings
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { viewOutput } from './view-command.js';
import { suitesWorkspace } from './view-tests.fixture.js';

/** The Tests tab of the page `variance view` writes, read from the picture in a browser. */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/cli view tests in a browser: skipped.\n  no browser — npx playwright install chromium\n',
  );
}

let browser: Browser;
let page: Page;
let root: string;

async function showDocument(path: string, hash = ''): Promise<void> {
  await page.goto(`file://${path}${hash}`);
  await page.locator('body[data-opened="yes"]').waitFor();
}

// The written file is its own document, read as a person opens it from disk: the document is the subject, and every test shares the one page.
beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-tests-page-')));
  root = await suitesWorkspace();
  const path = (await viewOutput({ command: 'view', suite: 'unit' }, root)).out.trim();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await showDocument(path);
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await browser?.close();
});

const open = async (hash: string): Promise<void> => {
  // Away first: an address the page is already at draws nothing again.
  await page.evaluate(() => (location.hash = '#overview'));
  await page.locator('nav.tabs a[href="#overview"][aria-current="page"]').waitFor();
  await page.evaluate((to) => (location.hash = to), hash);
  await page.locator('.shape').first().waitFor();
  // The page keeps what was pressed, so a test starts from what it opens with.
  await press('code entered');
  await press('number of cases');
};
const rows = (): Promise<string[]> => page.locator('.shape a.tier .tiername').allTextContents();
const press = (name: string) => page.locator('.shape button', { hasText: name }).click();
const widths = (): Promise<number[]> => page.locator('.shape a.tier .tierbar').evaluateAll((bars) => bars.map((bar) => Math.round(bar.getBoundingClientRect().width)));
const listed = (): Promise<string[]> => page.locator('section.part .body .row .cell:first-child').allTextContents();

describe.runIf(BROWSER_AVAILABLE)('the Tests tab in a browser', () => {
  it('draws the cases of every suite by size, and by time when asked', async () => {
    await open('#tests');
    expect(await rows()).toEqual(['4 or more packages', '2–3 packages', 'one package', 'one file']);
    expect(await page.locator('.shape .legend li').allTextContents()).toEqual(['unit4', 'e2e1']);
    await press('time taken');
    expect(await rows()).toEqual(['1–10 s', '0.1–1 s', '10–100 ms', 'under 10 ms']);
    await press('code entered');
    expect(await page.locator('dl.facts').textContent()).toBe('cases6unrun is not drawnnothing is recorded');
  });

  it('makes a row as wide as its cases, or as their time', async () => {
    await open('#tests');
    await press('number of cases');
    const [widest, , , narrow] = await widths();
    expect(narrow).toBeGreaterThan(widest!);
    await press('total time');
    const [slow, , , fast] = await widths();
    expect(slow).toBeGreaterThan(fast!);
  });

  it('opens a row on its cases, the slowest first, and a case of the open record from there', async () => {
    await open('#tests');
    await page.locator('.shape a.tier', { hasText: 'one file' }).click();
    await page.locator('h1.title', { hasText: 'one file' }).waitFor();
    expect(await listed()).toEqual(['one file', 'carries no time']);
    await page.locator('section.part a.go', { hasText: 'one file' }).click();
    await page.locator('section.part h2', { hasText: 'Regions entered' }).waitFor();
  });

  it('lists a case of another suite without a link this page could not follow', async () => {
    await open('#tests');
    await page.locator('.shape a.tier', { hasText: '4 or more packages' }).click();
    await page.locator('h1.title', { hasText: '4 or more packages' }).waitFor();
    expect(await listed()).toEqual(['four packages']);
    expect(await page.locator('section.part .body a.go').allTextContents()).toEqual(['@t/app']);
  });

  it('draws a package’s own cases on its page, and opens a row of them alone', async () => {
    await open(`#package/${encodeURIComponent('@t/core')}`);
    expect(await page.locator('.shape .legend li').allTextContents()).toEqual(['unit3']);
    await page.locator('.shape a.tier', { hasText: '2–3 packages' }).click();
    await page.locator('h1.title', { hasText: 'in @t/core' }).waitFor();
    expect(await listed()).toEqual(['two packages']);
  });

  it('says what it left out', async () => {
    await open('#tests');
    expect(await page.locator('.shape .left').textContent()).toBe('Left out: 1 case that entered no recorded function. The times do not count 1 case that carries no time.');
    await press('time taken');
    expect(await page.locator('.shape .left').textContent()).toBe('Left out: 1 case that carries no time.');
  });

  it('gives no time to a row whose cases carry none', async () => {
    await open(`#package/${encodeURIComponent('@t/lone')}`);
    expect(await page.locator('.shape a.tier .tiersaid').allTextContents()).toEqual(['1 case · 100%', 'no time']);
    expect(await page.locator('.shape .tierbar i').getAttribute('title')).toBe('unit: 1 case, no time');
  });

  it('says that the cases of a package entered nothing, and not that it has none', async () => {
    await open(`#package/${encodeURIComponent('@t/kit')}`);
    expect(await page.locator('.shape .empty, .shape .left').allTextContents()).toEqual(['No case has a row here.', 'Left out: 1 case that entered no recorded function.']);
  });

  it('says that a package it does not hold is not there, as for any address', async () => {
    await page.evaluate((to) => (location.hash = to), `#tier/${encodeURIComponent('size/one file/@nope/x')}`);
    await page.locator('main', { hasText: 'nothing' }).waitFor({ timeout: 5000 });
    expect(await page.locator('h1.title').allTextContents()).not.toContain('Cases that entered one file, in @nope/x');
  });
  it('names the test package without linking to a package outside this Map', async () => {
    const path = (await viewOutput({ command: 'view', suite: 'unit', from: 'packages/kit/src/index.ts' }, root)).out.trim();
    await showDocument(path, `#tier/${encodeURIComponent('size/4 or more packages')}`);
    await page.getByRole('heading', { name: 'Cases that entered 4 or more packages' }).waitFor();
    expect(await listed()).toEqual(['four packages']);
    const row = page.locator('section.part .body .row').filter({ hasText: '@t/app' });
    expect(await row.count()).toBe(1);
    expect(await row.getByRole('link', { name: '@t/app', exact: true }).count()).toBe(0);
  });

});
