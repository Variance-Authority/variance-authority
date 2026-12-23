import { existsSync } from 'node:fs';
import { waitForFonts } from '@variance-authority/core/format';
import { chromium, type Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) console.warn('skipping font-wait.chromium.test.ts: no Chromium binary is installed');

/** Two sources of one family, neither of which ever answers. */
const HTML = `<!doctype html><style>
  @font-face { font-family: Slow; src: url(/one.woff2); unicode-range: U+41 }
  @font-face { font-family: Slow; src: url(/two.woff2); unicode-range: U+42 }
  body { font-family: Slow }
</style>AB`;

/**
 * The wait is shipped to the page as source text, so only a page says whether it
 * runs there: a name it imports is defined in Node and missing in the browser.
 */
describe.skipIf(!BROWSER_AVAILABLE)('waiting for fonts in a page', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser?.close();
  });

  it('names every source a font that never answers was asked from', async () => {
    const page = await browser.newPage();
    await page.route('**/*', (route) => (route.request().url().endsWith('.woff2') ? undefined : route.fulfill({ contentType: 'text/html', body: HTML })));
    await page.clock.install();
    const asked = ['one', 'two'].map((name) => page.waitForRequest(`**/${name}.woff2`));
    await page.goto('http://fonts.test/', { waitUntil: 'commit' });
    await Promise.all(asked);

    const waited = waitForFonts.settle!(page).then(() => 'loaded', (error: Error) => error.message);
    await page.clock.runFor(15_000);

    expect(await waited).toMatch(/2 web font\(s\) had not loaded after 15000ms.*Slow from url\("\/one\.woff2"\).* or url\("\/two\.woff2"\)/);
    await page.close();
  });
});
