import { appendFileSync } from 'node:fs';
import { test as base } from '@playwright/test';
import { createPlaywrightRenderer } from '@variance-authority/playwright/renderer';
import type { Renderer } from '@variance-authority/raster';
import { varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';

// A page read in WebKit is painted in WebKit: each worker holds one renderer, in
// its project's own browser.
const test = base
  .extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures)
  .extend<object, { projectRenderer: Renderer }>({
    projectRenderer: [
      async ({ browserName }, use) => {
        const renderer = await createPlaywrightRenderer({ browser: browserName });
        await use(renderer);
        await renderer.close();
      },
      { scope: 'worker' },
    ],
    varianceRenderer: async ({ projectRenderer }, use) => use(projectRenderer),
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
    event.target.textContent = 'Paying by ' + event.pointerType;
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
      const answer = { project: testInfo.project.name, name, verdict, button: await button.textContent() };
      appendFileSync(process.env['ANSWERS'] ?? '', `${JSON.stringify(answer)}\n`);
    });
  }
});
