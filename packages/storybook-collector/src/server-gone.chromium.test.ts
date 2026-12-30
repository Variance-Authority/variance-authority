import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { describe, expect, it } from 'vitest';
import { storybookCollector } from './index.js';

/**
 * A run whose Storybook refuses the connection.
 *
 * One the operator named with `baseUrl` is the operator's to start, so the run
 * ends with an error that says so. One this collector serves itself is not.
 */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/storybook-collector (server gone): skipped, no browser — npx playwright install chromium\n',
  );
}

/** A server that answers every address with an empty preview, until it is stopped. */
async function preview(): Promise<{ readonly base: string; readonly stop: () => Promise<void> }> {
  const server = createServer((_, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<!doctype html><title>preview</title>');
  });
  await new Promise<void>((settle) => server.listen(0, '127.0.0.1', settle));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('the server has no port');
  return {
    base: `http://127.0.0.1:${address.port}`,
    stop: async () => {
      server.closeAllConnections();
      if (server.listening) await new Promise<void>((settle) => server.close(() => settle()));
    },
  };
}

const collectorAt = (baseUrl?: string, index = 'storybook-static/index.json') =>
  storybookCollector(baseUrl === undefined ? {} : { baseUrl })({
    config: {
      viewport: { width: 400, height: 300, deviceScaleFactor: 1, colorScheme: 'light' },
      subjects: { index },
    },
  } as never);

describe.runIf(BROWSER_AVAILABLE)('a run whose Storybook refuses the connection', () => {
  it('ends with an error the operator can act on when nothing listens at `baseUrl`', async () => {
    const { base, stop } = await preview();
    await stop();

    await expect(collectorAt(base)).rejects.toMatchObject({
      varianceOperatorError: true,
      message: expect.stringContaining(`nothing is listening at ${base}`),
    });
  }, 60_000);

  it('ends with the same error when it stops before a second worker opens', async () => {
    const { base, stop } = await preview();
    const collector = await collectorAt(base);
    try {
      await stop();
      await expect(collector.openWorker!()).rejects.toMatchObject({
        varianceOperatorError: true,
        message: expect.stringContaining(`nothing is listening at ${base}`),
      });
    } finally {
      await stop();
      await collector.close();
    }
  }, 60_000);

  it('does not tell the operator to start the server the collector runs itself', async () => {
    const built = mkdtempSync(join(tmpdir(), 'va-own-storybook-'));
    writeFileSync(join(built, 'index.json'), '{"v":5,"entries":{}}');
    writeFileSync(join(built, 'iframe.html'), '<!doctype html><title>preview</title>');
    const collector = await collectorAt(undefined, join(built, 'index.json'));
    await collector.close();

    const refused: unknown = await collector.openWorker!().catch((error: unknown) => error);

    expect(refused).toMatchObject({ message: expect.stringContaining('net::ERR_CONNECTION_REFUSED') });
    expect(refused).not.toHaveProperty('varianceOperatorError');
  }, 60_000);
});
