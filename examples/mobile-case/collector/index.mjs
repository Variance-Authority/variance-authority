import { devices } from 'playwright';
import { routeCollector } from '@variance-authority/route-collector';

/** One subject per device, so each has a baseline and an approval of its own. */
const DEVICES = {
  'checkout-desktop': devices['Desktop Chrome'],
  'checkout-pixel-7': devices['Pixel 7'],
  'checkout-pixel-7-landscape': devices['Pixel 7 landscape'],
};

/** The two revisions of the page; a real project checks one out and opens its own address. */
const PAGES = { before: '../page/before.html', after: '../page/after.html' };

export default async function mobileCollector({ config }) {
  const variant = process.env.MOBILE_CASE_VARIANT;
  if (!Object.hasOwn(PAGES, variant ?? '')) {
    throw new Error(`MOBILE_CASE_VARIANT is ${JSON.stringify(variant)}; set it to \`before\` or \`after\``);
  }
  const url = new URL(PAGES[variant], import.meta.url).href;

  // A route collector per device: Playwright sets density, touch and `isMobile`
  // when it opens a page, and never after.
  const collectors = {};
  const subjects = [];
  for (const [id, { viewport: size, deviceScaleFactor, isMobile, hasTouch }] of Object.entries(DEVICES)) {
    const viewport = { ...size, deviceScaleFactor, colorScheme: config.viewport.colorScheme };
    const planned = { subject: { id, kind: 'route' }, viewport };
    collectors[id] = await routeCollector({ routes: { [id]: url }, roots: ['main'], isMobile, hasTouch, wiring: false })({
      config: { ...config, viewport },
      plan: { subjects: [planned], notObserved: [], warnings: [] },
    });
    subjects.push(planned);
  }

  return {
    plan: async () => ({ subjects, notObserved: [], warnings: [] }),
    collect: (planned) => collectors[planned.subject.id].collect(planned),
    async close() {
      for (const collector of Object.values(collectors)) await collector.close();
    },
  };
}
