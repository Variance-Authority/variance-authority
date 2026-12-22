// One spec in two projects, so two workers record it. The service reports to
// the first alone: the second has no `baseURL`, or asks a service that reports
// nothing.
import { createServer } from 'node:http';
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';
import { quote } from '../pricing.mjs';

const test = base.extend(varianceFixtures);

test('reads the quote of its project', async ({ page }, { project }) => {
  if (project.name === 'first') {
    await page.goto('/?locale=en');
    await expect(page.getByTestId('quote')).toHaveText('1200 USD');
    return;
  }
  const silent = createServer((_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end(`<p data-testid="quote">${quote('de')}</p>`));
  await new Promise((listening) => silent.listen(0, listening));
  try {
    const port = project.name === 'silent' ? silent.address().port : process.env.VA_PORT;
    await page.goto(`http://localhost:${port}/?locale=de`);
    await expect(page.getByTestId('quote')).toHaveText('1200 EUR');
  } finally {
    silent.closeAllConnections();
    silent.close();
  }
});
