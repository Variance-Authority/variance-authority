// compass: variance-authority.reach.crossings
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { encodeTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { viewOutput } from './view-command.js';

/**
 * The page `variance view` writes, opened from its file in a browser: it
 * decodes the record it carries, the tabs route by address, the filter narrows
 * a table, a header sorts it, a row opens what it names, and the page asks the
 * network for nothing.
 */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/cli view page in a browser: skipped.' + '\n  no browser — npx playwright install chromium\n',
  );
}

const TESTS = [
  { file: 'src/fast.test.ts', duration: 90 },
  { file: 'src/slow.test.ts', duration: 4200 },
  { file: 'src/mid.test.ts', duration: 700 },
];

const COVERAGE = {
  version: 3,
  instrumentation: 'fixture',
  tests: TESTS.map(({ file, duration }, index) => ({
    file, duration, ...(index === 0 ? { phases: { collect: 10, cases: duration } } : {}), complete: true, preconditions: [],
  })),
  modules: [
    {
      file: 'src/world.ts',
      sourceDigest: 'd',
      instrumented: true,
      blocks: [
        { ordinal: 0, kind: 'module' as const, digest: 'b', name: '', path: '', startLine: 1, endLine: 3, source: true, testFiles: ['src/slow.test.ts'] },
        { ordinal: 1, kind: 'function' as const, digest: 'one', name: 'one', path: 'one', startLine: 2, endLine: 2, source: true, testFiles: ['src/slow.test.ts'] },
        { ordinal: 2, kind: 'function' as const, digest: 'two', name: 'two', path: 'two', startLine: 3, endLine: 3, source: true, testFiles: [] },
      ],
    },
  ],
};

let browser: Browser | undefined;
let page: Page | undefined;
const requests: string[] = [];

/** The first cell of each row drawn in the page's first table. */
const firstCells = (): Promise<string[]> => page!.locator('section.part').first().locator('.body .row .cell:first-child').allTextContents();
const go = async (hash: string): Promise<void> => {
  await page!.evaluate((to) => (location.hash = to), hash);
};

beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-page-cache-')));
  const root = mkdtempSync(join(tmpdir(), 'va-view-page-'));
  execFileSync('git', ['init', '--quiet', root]);
  const at = testCoverageFile(root, {});
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, Buffer.from(encodeTestCoverage(COVERAGE)));
  writeFileSync(commitRunsFile(at), JSON.stringify({ latest: '2026-11-27T05:13:00.000Z', runs: 1, landings: [{ files: ['src/slow.test.ts'], machine: { arch: 'x64', cores: 2 } }] }));
  const path = (await viewOutput({ command: 'view' }, root)).out.trim();
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('request', (request) => requests.push(request.url()));
  await page.goto(`file://${path}`);
  await page.locator('body[data-opened="yes"]').waitFor();
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await browser?.close();
});

describe.runIf(BROWSER_AVAILABLE)('the view page in a browser', () => {
  it('opens on the overview with findings and keeps one primary navigation row', async () => {
    const links = page!.locator('nav.tabs a');
    expect(await links.allTextContents()).toEqual(['Overview', 'Map', 'Tests', 'History', 'Record']);
    expect(await page!.locator('nav.tabs a[aria-current="page"]').textContent()).toBe('Overview');
    expect(await page!.locator('main').textContent()).toContain('2 of 3 recorded regions entered');
    expect(await page!.locator('main').textContent()).toContain('66.7%');
    expect(await page!.locator('main').textContent()).toContain('10 ms before cases');
    await page!.getByRole('link', { name: 'src/slow.test.ts', exact: true }).click();
    await page!.locator('h1.title', { hasText: 'src/slow.test.ts' }).waitFor();
    await page!.setViewportSize({ width: 375, height: 800 });
    try {
      expect(await links.evaluateAll((nodes) => new Set(nodes.map((node) => node.getBoundingClientRect().top)).size)).toBe(1);
    } finally {
      await page!.setViewportSize({ width: 1280, height: 800 });
    }
  });

  it('sets the overview\'s cards as far apart down as across', async () => {
    await go('#overview');
    const [first, beside, below] = await page!.locator('.overview-card').evaluateAll((cards) => cards.map((card) => card.getBoundingClientRect().toJSON() as DOMRect));
    expect(below!.top - Math.max(first!.bottom, beside!.bottom)).toBeCloseTo(beside!.left - first!.right, 1);
  });

  it('opens the requested evidence measure from the overview', async () => {
    const chooser = page!.getByRole('combobox', { name: 'Measure' });
    for (const [label, expected] of [['Explore test cost', 'cost'], ['Explore coverage', 'coverage']]) {
      await go('#overview');
      await page!.getByRole('link', { name: label!, exact: true }).click();
      await chooser.waitFor();
      expect(await chooser.inputValue()).toBe(expected);
      if (expected === 'coverage') {
        await page!.getByRole('group', { name: 'Treemap' }).getByRole('button', { name: /^src\/ · .*66\.7% entered/u }).waitFor();
      }
    }
  });

  it('keeps the timeline address informative when no timeline is available in Tests', async () => {
    await go('#timeline');
    await page!.locator('nav.tabs a[href="#tests"][aria-current="page"]').waitFor();
    expect(await page!.getByRole('link', { name: 'Timeline', exact: true }).count()).toBe(0);
    expect(await page!.locator('main').textContent()).toContain('no start');
  });

  it('lists the machines the runs beside the record name, with how many test files each ran', async () => {
    await go('#run-metadata');
    await page!.locator('nav.tabs a[href="#record"][aria-current="page"]').waitFor();
    expect(await firstCells()).toEqual(['x64, 2 cores', '(none named)']);
  });

  it('routes a tab by its address', async () => {
    await go('#files');
    await page!.locator('nav.tabs a[href="#tests"][aria-current="page"]').waitFor();
    // In the record's order, which is by path.
    expect(await firstCells()).toEqual(['src/fast.test.ts', 'src/mid.test.ts', 'src/slow.test.ts']);
  });

  it('narrows the rows as the filter is typed', async () => {
    await go('#files');
    await page!.locator('input.vfilter').fill('slow');
    await page!.locator('section.part h2 .count', { hasText: '1 of 3' }).waitFor();
    expect(await firstCells()).toEqual(['src/slow.test.ts']);
    await page!.locator('input.vfilter').fill('');
    await page!.locator('section.part h2 .count', { hasText: /^3$/u }).waitFor();
  });

  it('sorts a number column slowest first, then fastest first', async () => {
    await go('#files');
    const took = page!.locator('.row.head button.col', { hasText: /^runner duration$/u });
    await took.click();
    expect(await firstCells()).toEqual(['src/slow.test.ts', 'src/mid.test.ts', 'src/fast.test.ts']);
    await took.click();
    expect(await firstCells()).toEqual(['src/fast.test.ts', 'src/mid.test.ts', 'src/slow.test.ts']);
  });

  it('opens a test file from its row, and follows what it entered to the module', async () => {
    await go('#files');
    await page!.locator('a.go', { hasText: 'src/slow.test.ts' }).click();
    await page!.locator('h1.title', { hasText: 'src/slow.test.ts' }).waitFor();
    expect(page!.url()).toMatch(/#test\/src%2Fslow\.test\.ts$/u);
    await page!.locator('a.go', { hasText: 'src/world.ts' }).first().click();
    await page!.locator('h1.title', { hasText: 'src/world.ts' }).waitFor();
  });

  it('opens the History tab, and says why it draws no series where no share is configured', async () => {
    await go('#history');
    await page!.locator('nav.tabs a[href="#history"][aria-current="page"]').waitFor();
    expect(await page!.locator('dl.facts').textContent()).toContain('no share is configured, so no mainline record is kept');
  });

  it('says so for an address that names nothing in the record', async () => {
    await go('#test/src%2Fnothing.ts');
    await page!.locator('main p.empty', { hasText: 'The page holds nothing at test/' }).waitFor();
  });

  it('scrolls a table wider than the window sideways, its header moving with its rows', async () => {
    await page!.setViewportSize({ width: 375, height: 800 });
    try {
      await go('#regions');
      const grid = page!.locator('.grid').first();
      await grid.locator('.body .row').first().waitFor();
      const reach = await grid.evaluate((held) => {
        const wider = held.scrollWidth > held.clientWidth;
        held.scrollLeft = held.scrollWidth;
        const edge = held.getBoundingClientRect().right;
        const last = held.querySelector('.row.head button.col:last-of-type')!.getBoundingClientRect();
        const header = held.querySelector('.row.head > :first-child')!.getBoundingClientRect().left;
        const row = held.querySelector('.body .row > :first-child')!.getBoundingClientRect().left;
        return { wider, lastShown: last.right <= edge + 1, aligned: Math.abs(header - row) < 1 };
      });
      expect(reach).toEqual({ wider: true, lastShown: true, aligned: true });
    } finally {
      await page!.setViewportSize({ width: 1280, height: 800 });
    }
  });

  it('asked the network for nothing but its own file', () => {
    expect(requests.filter((url) => !url.startsWith('file://'))).toEqual([]);
  });
});
