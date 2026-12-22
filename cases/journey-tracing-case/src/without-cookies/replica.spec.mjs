// Two processes serve one head, as a clustered service does, and no request
// that carries a journey reaches the second.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test as base } from '@playwright/test';
import { varianceFixtures } from '@variance-authority/playwright-test';

const test = base.extend(varianceFixtures);
const src = dirname(dirname(fileURLToPath(import.meta.url)));

const freePort = async () => {
  const probe = createServer().listen(0);
  await once(probe, 'listening');
  const { port } = probe.address();
  probe.close();
  await once(probe, 'close');
  return port;
};

test('reads euros without cookies from the second process of the service', async ({ page }) => {
  const port = await freePort();
  const second = spawn(process.execPath, ['server.mjs'], {
    cwd: src,
    env: { ...process.env, VA_PORT: String(port), VA_ROOT: dirname(src), VARIANCE_AUTHORITY_EVENTS: '1', VARIANCE_AUTHORITY_JOURNEYS: '1', VARIANCE_AUTHORITY_HEAD: 'pricing' },
    stdio: 'ignore',
  });
  try {
    const quote = `http://localhost:${port}/api/quote?locale=de`;
    // Asked from here and not from the page, so the page's own request is the first it answers with a quote.
    await expect.poll(() => fetch(`http://localhost:${port}/`).then(({ ok }) => ok, () => false)).toBe(true);
    // A plain Playwright spec, as an adopter writes it: the page it opens is the subject.
    await page.goto('/?locale=en');
    await expect(page.getByTestId('quote')).toHaveText('1200 USD');
    expect(await page.evaluate(async (api) => (await fetch(api, { mode: 'no-cors', credentials: 'omit' })).type, quote)).toBe('opaque');
  } finally {
    second.kill();
  }
});
