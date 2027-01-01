import { existsSync } from 'node:fs';
import { waitForFonts } from '@variance-authority/core/format';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { leaseBrowser, type Lease } from './browsers.js';
import { PagePool } from './page-pool.js';

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/playwright (font wait): skipped.\n  no browser — npx playwright install chromium\n',
  );
}

/** Two sources of one family, neither of which ever answers. */
const HTML = `<!doctype html><style>
  @font-face { font-family: Slow; src: url(http://fonts.test/one.woff2); unicode-range: U+41 }
  @font-face { font-family: Slow; src: url(http://fonts.test/two.woff2); unicode-range: U+42 }
  body { font-family: Slow }
</style>AB`;

/**
 * The wait is shipped to the page as source text, so only a page says whether it
 * runs there: a name it imports is defined in Node and missing in the browser.
 */
describe.skipIf(!BROWSER_AVAILABLE)('waiting for fonts in a page', () => {
  let browser: Lease<Browser>;
  let pool: PagePool;

  beforeAll(async () => {
    browser = await leaseBrowser('chromium', { headless: true, args: [] });
    pool = new PagePool(browser.value, 1, { timezoneId: 'UTC', locale: 'en-US' }, () => {}, async () => {});
  });

  afterAll(async () => {
    await pool?.close();
    await browser?.release();
  });

  it('names every source a font that never answers was asked from', async () => {
    const { page, release } = await pool.acquire({ width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' }, false);
    await page.route('**/*.woff2', () => {});
    await page.clock.install();
    const asked = ['one', 'two'].map((name) => page.waitForRequest(`**/${name}.woff2`));
    await page.setContent(HTML, { waitUntil: 'commit' });
    await Promise.all(asked);

    const waited = waitForFonts.settle!(page).then(() => 'loaded', (error: Error) => error.message);
    await page.clock.runFor(15_000);

    expect(await waited).toMatch(/2 web font\(s\) had not loaded after 15000ms.*Slow from url\("http:\/\/fonts\.test\/one\.woff2"\).* or url\("http:\/\/fonts\.test\/two\.woff2"\)/);
    release(false);
  });
});
