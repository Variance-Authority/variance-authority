import { readFile } from 'node:fs/promises';
import { devices } from 'playwright';
import { normalize } from '@variance-authority/core/rules';
import { acquireFromAgent, createHarness } from '@variance-authority/playwright';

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
  // `scripts/run-case.mjs` builds it from `src/page-agent.js` before a run.
  const bundle = await readFile(new URL('../dist/page-agent.bundle.js', import.meta.url), 'utf8');

  // A harness per device, on one shared browser: Playwright sets density, touch
  // and `isMobile` when it opens a context, and never after.
  const opened = {};
  for (const [id, device] of Object.entries(DEVICES)) {
    const { deviceScaleFactor, isMobile, hasTouch } = device;
    const viewport = { ...device.viewport, deviceScaleFactor, colorScheme: config.viewport.colorScheme };
    const harness = await createHarness({
      url: new URL('../page/checkout.html', import.meta.url).href,
      bundle,
      viewport,
      isMobile,
      hasTouch,
      fonts: config.fonts,
    });
    if (variant === 'before') await harness.page.addStyleTag({ content: TOUCH });
    opened[id] = { harness, viewport };
  }

  return {
    async plan() {
      const subjects = Object.keys(DEVICES).map((id) => ({ subject: { id, kind: 'fixture' } }));
      return { subjects, notObserved: [], warnings: [] };
    },

    async collect({ subject }) {
      const { harness, viewport } = opened[subject.id];
      const read = await acquireFromAgent(harness.page, undefined, {
        subject,
        viewport,
        engine: harness.engine,
        fonts: config.fonts,
      });
      const { document, capture } = JSON.parse(read);
      return { ok: true, document, snapshot: normalize(capture) };
    },

    async close() {
      for (const { harness } of Object.values(opened)) await harness.close();
    },
  };
}
