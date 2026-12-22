// The front end answers on a port of its own, as a development server does. A
// plain `fetch` to another origin takes no cookies along.
import { createServer } from 'node:http';
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('asks for euros from a page another port serves', async ({ page }) => {
  const front = createServer((_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>front</title>'));
  await new Promise((listening) => front.listen(0, listening));
  await page.goto(`http://localhost:${front.address().port}/`);
  const answered = await page.evaluate(
    async (api) => (await fetch(api, { mode: 'no-cors' })).type,
    `http://localhost:${process.env.VA_PORT}/api/quote?locale=de`,
  );
  expect(answered).toBe('opaque');
  front.close();
});
