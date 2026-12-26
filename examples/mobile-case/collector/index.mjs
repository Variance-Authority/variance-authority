import { readFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright';
import { normalize } from '@variance-authority/core/rules';
import { CHROMIUM_RASTER_ARGS, acquireFrom, bundlePageAgent } from '@variance-authority/playwright-test';

/** One subject per device, so each has a baseline and an approval of its own. */
const DEVICES = {
  'checkout-desktop': devices['Desktop Chrome'],
  'checkout-pixel-7': devices['Pixel 7'],
  'checkout-pixel-7-landscape': devices['Pixel 7 landscape'],
};

/**
 * Room for a finger on a touch screen. The page has it `before` and lost it
 * `after`; a real project checks the revision out and opens its own address.
 */
const TOUCH = '@media (pointer: coarse) { button { padding: 18px } }';

export default async function mobileCollector({ config }) {
  const variant = process.env.MOBILE_CASE_VARIANT;
  if (variant !== 'before' && variant !== 'after') {
    throw new Error(`MOBILE_CASE_VARIANT is ${JSON.stringify(variant)}; set it to \`before\` or \`after\``);
  }
  const agent = await bundlePageAgent();
  const html = await readFile(new URL('../page/checkout.html', import.meta.url), 'utf8');
  const browser = await chromium.launch({ args: [...CHROMIUM_RASTER_ARGS] });

  return {
    async plan() {
      const subjects = Object.keys(DEVICES).map((id) => ({ subject: { id, kind: 'fixture' } }));
      return { subjects, notObserved: [], warnings: [] };
    },

    async collect({ subject }) {
      const { defaultBrowserType: _, ...device } = DEVICES[subject.id];
      // A context per subject: Playwright sets density, touch and `isMobile` when it opens one.
      const context = await browser.newContext(device);
      try {
        const page = await context.newPage();
        await page.setContent(html);
        if (variant === 'before') await page.addStyleTag({ content: TOUCH });
        await page.evaluate(agent);
        const { document, capture } = await acquireFrom(page, page.locator('main'), {
          subject,
          engine: `chromium@${browser.version()}`,
          fonts: config.fonts,
        });
        return { ok: true, document, snapshot: normalize(capture) };
      } finally {
        await context.close();
      }
    },

    close: () => browser.close(),
  };
}
