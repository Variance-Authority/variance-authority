// compass: variance-authority.reach.crossings
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { parseArgs } from '../parse.js';
import { viewOutput } from './view-command.js';
import { mappedWorkspace, recordWorkspace } from './view-map.fixture.js';

const START = 'packages/kit/src/tool/main.ts';
const BROWSER_AVAILABLE = existsSync(chromium.executablePath());
let browser: Browser;
let page: Page;
let root: string;

beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-from-cache-')));
  root = await mappedWorkspace({
    [START]: "import { configured } from '../../../app/src/config.js';\nexport const run = configured;\n",
    'packages/kit/src/tool/check.ts': "import { core } from '@t/core';\nexport const checked = core();\n",
    'packages/app/src/config.ts': "import './unresolved.js';\nexport const configured = true;\n",
  });
  recordWorkspace(root);
  browser = await chromium.launch();
  page = await browser.newPage();
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await browser?.close();
});

function view(from: string) {
  const request = parseArgs(['view', '--from', from]);
  if (request.command !== 'view') throw new Error('expected view');
  return viewOutput(request, root);
}

async function opened(from: string): Promise<string> {
  const { out } = await view(from);
  await page.goto(pathToFileURL(out.trim()).href);
  await page.locator('body[data-opened="yes"]').waitFor();
  return out;
}

function packages(): Promise<string[]> {
  return page.locator('svg.map a.package').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-key') ?? '').sort());
}

describe.runIf(BROWSER_AVAILABLE)('the Map from a source path', () => {
  it('draws the cross-package import the starting file makes and omits imports of unreached files', async () => {
    await opened(START);
    expect(await packages()).toEqual(['@t/app', '@t/kit']);
    expect(await page.locator('main').textContent()).toContain(START);
    expect(await page.locator('main').textContent()).toMatch(/1 file with incomplete import data/u);
    const paths = await page.locator('svg.map path.takes').evaluateAll(nodes => nodes.map(node => node.getAttribute('d')).join(''));
    expect(paths.match(/M/gu)).toHaveLength(1);
  });

  it('starts at every file under a directory and refuses an unknown path', async () => {
    const directory = await opened('packages/kit/src/tool/');
    expect(directory).not.toBe((await view(START)).out);
    expect(await packages()).toEqual(['@t/app', '@t/core', '@t/kit']);
    await expect(view('missing/')).rejects.toThrow(/missing.*not found/u);
  });
});
