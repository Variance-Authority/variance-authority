import { createServer } from 'node:http';
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);

test('asks another host for something, without cookies', async ({ page }) => {
  const other = createServer((_, response) => response.writeHead(200, { 'access-control-allow-origin': '*' }).end('a font'));
  await new Promise((listening) => other.listen(0, '127.0.0.1', listening));
  await page.goto('/?locale=en');
  const answer = await page.evaluate(async (url) => (await fetch(url)).text(), `http://127.0.0.1:${other.address().port}/font`);
  expect(answer).toBe('a font');
  other.close();
});
