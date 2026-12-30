import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { describe, expect, it } from 'vitest';
import { storybookCollector } from './index.js';

/**
 * A run whose `baseUrl` names a Storybook that refuses the connection.
 *
 * A Storybook nobody started is the operator's to fix, so the run ends with an
 * error that says so. One that stops later is not that mistake.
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

const collectorAt = (baseUrl: string) =>
  storybookCollector({ baseUrl })({
    config: {
      viewport: { width: 400, height: 300, deviceScaleFactor: 1, colorScheme: 'light' },
      subjects: { index: 'storybook-static/index.json' },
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

  it('does not say it was never started when it stops after the preview opened', async () => {
    const { base, stop } = await preview();
    const collector = await collectorAt(base);
    try {
      await stop();
      const refused: unknown = await collector.openWorker!().catch((error: unknown) => error);
      expect(refused).toMatchObject({ message: expect.stringContaining('net::ERR_CONNECTION_REFUSED') });
      expect(refused).not.toHaveProperty('varianceOperatorError');
    } finally {
      await stop();
      await collector.close();
    }
  }, 60_000);
});
