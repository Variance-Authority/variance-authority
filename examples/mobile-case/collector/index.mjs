import { readFile } from 'node:fs/promises';
import { chromium, devices } from 'playwright';
import { normalize } from '@variance-authority/core/rules';
import { AGENT, bundlePageAgent } from '@variance-authority/playwright-test';

/** One subject per device, so each has a baseline and an approval of its own. */
const DEVICES = {
  desktop: devices['Desktop Chrome'],
  'pixel-7': devices['Pixel 7'],
  'pixel-7-landscape': devices['Pixel 7 landscape'],
};

/**
 * The checkout page as this revision has it. `before` gives the button room for
 * a finger on a touch screen, and `after` lost that rule; a real project checks
 * the revision out and opens its own address.
 */
async function checkout() {
  const page = await readFile(new URL('../page/checkout.html', import.meta.url), 'utf8');
  const touch = process.env.MOBILE_CASE_VARIANT === 'after' ? '' : '@media (pointer: coarse) { button { padding: 18px } }';
  return page.replace('/* touch */', touch);
}

export default async function mobileCollector({ config }) {
  const agent = await bundlePageAgent();
  const html = await checkout();
  const browser = await chromium.launch();

  return {
    async plan() {
      const subjects = Object.keys(DEVICES).map((name) => ({ subject: { id: `checkout-${name}`, kind: 'fixture' } }));
      return { subjects, notObserved: [], warnings: [] };
    },

    async collect({ subject }) {
      const { defaultBrowserType: _, ...device } = DEVICES[subject.id.slice('checkout-'.length)];
      // A context per subject: Playwright sets density, touch and `isMobile` when it opens one.
      const context = await browser.newContext(device);
      try {
        const page = await context.newPage();
        await page.setContent(html);
        await page.evaluate(agent);
        const acquired = await page
          .locator('main')
          .evaluate((root, [name, request]) => globalThis[name].acquire(root, request), [
            AGENT,
            { subject, engine: `chromium@${browser.version()}`, fonts: config.fonts },
          ]);
        const { document, capture } = JSON.parse(acquired);
        return { ok: true, document, snapshot: normalize(capture) };
      } finally {
        await context.close();
      }
    },

    close: () => browser.close(),
  };
}
