import { readFileSync } from 'node:fs';
import { test as base, expect } from '@playwright/test';
import { varianceFixtures, type VarianceFixtures, type VarianceWorkerFixtures } from '@variance-authority/playwright-test';
import { moduleId } from '@variance-authority/sense/journal';

const test = base.extend<VarianceFixtures, VarianceWorkerFixtures>(varianceFixtures);

// The page enters a region of `src/page.ts` for each thing it does, the way an
// instrumented build's collector would: `wire` as it loads, and `handle` when
// its button is clicked once wired, a second after it loads.
const PAGE = moduleId(
  'packages/playwright-test/test/fixtures/parting/src/page.ts',
  readFileSync(new URL('../src/page.ts', import.meta.url), 'utf8'),
);
const page = `<script>
const entered = new Set([0]);
globalThis.__variance_authority_execution__ = {
  drain: () => {
    const hits = [...entered];
    entered.clear();
    return { instrumentation: 'sense:instrument/presence-v6', modules: [{ id: '${PAGE}', hits, shared: [] }] };
  },
};
entered.add(1);
addEventListener('DOMContentLoaded', () => {
  const go = document.getElementById('go');
  setTimeout(() => {
    go.onclick = () => { entered.add(2); document.getElementById('done').textContent = 'done'; };
    go.dataset.ready = '1';
  }, 1_000);
});
</script>
<button id="go">Go</button><p id="done"></p>`;

// Clicks before the page has wired its button on its first attempt, and throws; waits on its retry.
test('clicks', async ({ page: tab }, info) => {
  await tab.setContent(page);
  if (info.retry > 0) await tab.locator('#go[data-ready]').waitFor();
  await tab.click('#go');
  await expect(tab.locator('#done')).toHaveText('done', { timeout: 1_500 });
});

// Throws on its first attempt after running the same code its retry runs.
test('fails once over the same code', async ({ page: tab }, info) => {
  await tab.setContent(page);
  expect(info.retry).toBeGreaterThan(0);
});

test('runs once', async ({ page: tab }) => {
  await tab.setContent(page);
});
