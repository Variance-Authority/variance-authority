import { appendFileSync } from 'node:fs';
import { test as base } from '@playwright/test';
import { createPlaywrightRenderer } from '@variance-authority/playwright/renderer';
import { varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';

// A page read in WebKit is painted in WebKit: the renderers the guide has a
// reader write, for the timezone and locale of each page.
const test = base
  .extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures)
  .extend<object, Pick<VarianceWorkerFixtures, 'varianceRenderers'>>({
    varianceRenderers: [async ({ browserName }, use) => {
      const launched = new Map<string, ReturnType<typeof createPlaywrightRenderer>>();
      await use({
        // One for each timezone and locale your tests set.
        for: (region) => {
          const key = `${region.timezoneId} ${region.locale}`;
          const renderer = launched.get(key) ?? createPlaywrightRenderer({ ...region, browser: browserName });
          launched.set(key, renderer);
          return renderer;
        },
      });
      for (const renderer of launched.values()) await (await renderer).close();
    }, { scope: 'worker' }],
  });

// Each case opens the same page. A run with REGRESSED set adds the case's own
// style to it; `as it was` adds none, so it is the control of that run.
const STYLES = {
  'as it was': '',
  'touch screens': '@media (pointer: coarse) { button { padding: 24px } }',
  'dense screens': '@media (min-resolution: 2dppx) { button { padding: 24px } }',
  'narrow windows': '@media (max-width: 600px) { button { padding: 24px } }',
  'phones on their side': '@media (orientation: landscape) and (max-height: 500px) { button { padding: 24px } }',
  'wide windows': '@media (min-width: 1000px) { button { padding: 24px } }',
  'a page after a tap': 'button[data-paying-by=touch] { padding: 24px }',
};

const page = (regression: string): string => `<!doctype html>
<meta name="viewport" content="width=device-width">
<style>
  body { margin: 0; font: 16px sans-serif }
  main { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; padding: 16px }
  button { padding: 12px; border: 0; background: #1a56db; color: #fff }
  @media (max-width: 600px) { main { grid-template-columns: 1fr } }
  ${regression}
</style>
<main><p>Total 42.00</p><button>Pay now</button></main>
<script>
  document.querySelector('button').addEventListener('pointerdown', (event) => {
    event.target.dataset.payingBy = event.pointerType;
  });
</script>`;

test.describe('checkout', () => {
  for (const [name, style] of Object.entries(STYLES)) {
    test(name, async ({ page: tab, variance, hasTouch }, testInfo) => {
      const body = page(process.env['REGRESSED'] === undefined ? '' : style);
      await tab.route('http://shop.test/', (route) => route.fulfill({ contentType: 'text/html', body }));
      await tab.goto('http://shop.test/');
      const button = tab.getByRole('button');
      await (hasTouch ? button.tap() : button.click());

      const { verdict } = await variance(tab.locator('main'));
      const answer = { project: testInfo.project.name, name, verdict };
      appendFileSync(process.env['ANSWERS'] ?? '', `${JSON.stringify(answer)}\n`);
    });
  }
});
