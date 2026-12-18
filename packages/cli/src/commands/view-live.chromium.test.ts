// compass: variance-authority.reach.crossings
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { expect, it, vi } from 'vitest';
import { serveLiveView } from './view-live-server.js';
import { mappedWorkspace } from './view-map.fixture.js';

const available = existsSync(chromium.executablePath());

it.runIf(available)('switches saved and typed Map starts without opening another document', async () => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-live-map-cache-')));
  const root = await mappedWorkspace({
    'variance.config.json': JSON.stringify({ view: { lenses: { Toolkit: 'packages/kit/src/index.ts' } } }),
  });
  const held = await serveLiveView({ command: 'view', live: true }, root);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(held.url);
    await page.locator('body[data-opened="yes"]').waitFor();
    await page.evaluate(() => { document.body.dataset['sameDocument'] = 'yes'; });

    const packages = () => page.locator('svg.map a.package').evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('data-key')).sort());
    await page.getByLabel('Map lens').selectOption({ label: 'Toolkit' });
    await page.getByRole('heading', { name: /Starting packages/u }).waitFor();
    expect(await packages()).toEqual(['@t/core', '@t/kit']);

    const path = page.getByRole('searchbox', { name: 'Start from' });
    await path.fill('packages/app/src/index.ts');
    await page.getByRole('button', { name: 'Show Map' }).click();
    await page.waitForURL(/from=packages%2Fapp/u);
    expect(await packages()).toEqual(['@t/app', '@t/core', '@t/kit']);

    await path.fill('packages/missing/');
    await page.getByRole('button', { name: 'Show Map' }).click();
    await page.getByRole('status').filter({ hasText: /not found/u }).waitFor();
    expect(await packages()).toEqual(['@t/app', '@t/core', '@t/kit']);
    expect(await page.locator('body').getAttribute('data-same-document')).toBe('yes');
  } finally {
    await browser.close();
    await held.close();
    vi.unstubAllEnvs();
  }
}, 30_000);
