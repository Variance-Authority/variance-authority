// compass: variance-authority.reach.crossings
import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ParsedView } from '../view-args.js';
import { viewOutput } from './view-command.js';
import { serveLiveView } from './view-live-server.js';
import { atMainline, commitTo, mappedWorkspace, onePackage, recordWorkspace } from './view-map.fixture.js';

/** The Map tab of the page `variance view` writes, read from the picture in a browser. */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/cli view map in a browser: skipped.\n  no browser — npx playwright install chromium\n',
  );
}

let browser: Browser;
let page: Page;
let barePath: string;
let documents = 0;
let scopedRoot: string;
const START = 'packages/kit/src/tool/main.ts';
const requests: string[] = [];

// Keep each offline document at its own address and reuse one page to read them.
async function documentOf(root: string, request: ParsedView = { command: 'view' }): Promise<string> {
  const path = (await viewOutput(request, root)).out.trim();
  const copy = `${path}.${documents++}.html`;
  copyFileSync(path, copy);
  return copy;
}

async function showing(url: string): Promise<Page> {
  await page.goto(url);
  await page.locator('body[data-opened="yes"]').waitFor();
  return page;
}

async function opened(root: string, request?: ParsedView): Promise<Page> {
  return showing(`file://${await documentOf(root, request)}`);
}

beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-view-map-cache-')));
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('request', (request) => requests.push(request.url()));
  const root = await mappedWorkspace();
  for (const value of [2, 3]) commitTo(root, 'packages/lone/src/index.ts', `export const lone = () => ${value};\n`);
  commitTo(root, 'packages/app/src/index.ts', "import { core } from '@t/core';\nimport { kit } from '@t/kit';\nexport const app = () => kit() + core();\n");
  atMainline(root);
  writeFileSync(join(root, 'packages/kit/README.md'), 'kit\n');
  barePath = await documentOf(root);
  recordWorkspace(root, true);
  await opened(root, { command: 'view', concurrent: true });
  scopedRoot = await mappedWorkspace({
    'packages/lone/package.json': JSON.stringify({ name: '@t/lone', exports: './missing.scss' }),
    [START]: "import { configured } from '../../../app/src/config.js';\nexport const run = configured;\n",
    'packages/kit/src/tool/check.ts': "import { core } from '@t/core';\nimport './check.scss';\nexport const checked = core();\n",
    'packages/kit/src/tool/check.scss': '@use "~@t/lone?theme";\n',
    'packages/app/src/config.ts': "import '@t/core/missing-subpath';\nexport const configured = true;\n",
  });
  recordWorkspace(scopedRoot);
}, 60_000);

afterAll(async () => {
  vi.unstubAllEnvs();
  await browser?.close();
});

const open = async (hash: string): Promise<void> => {
  await page.evaluate((to) => (location.hash = to), hash);
  await page.locator('svg.map').first().waitFor();
};
const node = (name: string) => page.locator(`svg.map a.package[data-key="${name}"]`);
/** The packages drawn and not dimmed. */
const lit = (): Promise<string[]> => page.locator('svg.map a.box:not(.off)').evaluateAll((nodes) => nodes.map((held) => (held as HTMLElement).dataset['key']!).sort());
const colour = (by: string) => page.locator('.colour button', { hasText: by }).click();
const legend = (): Promise<string[]> => page.locator('.legend li').allTextContents();
const bucket = (name: string): Promise<string | null> => node(name).getAttribute('data-bucket');

describe.runIf(BROWSER_AVAILABLE)('the Map tab in a browser', () => {
  it('parts the package this checkout edited, what stands on it, and the rest, and names the commit compared with', async () => {
    await open('#map');
    await colour('this change');
    expect(await Promise.all(['@t/kit', '@t/app', '@t/core', '@t/lone'].map(bucket))).toEqual(['edited', 'stands on an edited package', 'neither', 'neither']);
    expect(await page.locator('main').textContent()).toMatch(/1 file differs from [0-9a-f]{9}, where this checkout left origin\/main, in 1 package/u);
    await colour('layer');
  });

  it('colours by the commits that changed each package, and lists them beside what stands on it and its own tests', async () => {
    await open('#map');
    await colour('how often it changes');
    expect(await Promise.all(['@t/lone', '@t/app', '@t/core'].map(bucket))).toEqual(['2 commits', '1 commit', 'no commit']);
    const listed = page.locator('section.part', { has: page.locator('h2', { hasText: 'Packages by commits' }) }).locator('.body .row');
    expect(await listed.evaluateAll((rows) => rows.map((row) => [...row.querySelectorAll('.cell')].map((cell) => cell.textContent!).join('|')))).toEqual(['@t/lone|2|0|', '@t/app|1|0|']);
    expect(await page.locator('main').textContent()).toMatch(/3 of the 4 on origin\/main since \d{4}-\d\d-\d\d changed source of a package here/u);
    await colour('layer');
  });

  it('colours by the unmerged changes that edit each package, and a package names them and the files', async () => {
    await open('#map');
    await colour('unmerged work');
    expect(await Promise.all(['@t/kit', '@t/core'].map(bucket))).toEqual(['1 unmerged change', 'no unmerged change']);
    await colour('layer');
    await open('#package/%40t%2Fkit');
    const rows = page.locator('section.part', { has: page.locator('h2', { hasText: 'Files they edit' }) }).locator('.body .row');
    expect(await rows.evaluateAll((held) => held.map((row) => [...row.querySelectorAll('.cell')].map((cell) => cell.textContent!).slice(1, 2).join('|')))).toEqual(['packages/kit/README.md']);
  });

  it('draws every package above every package it takes, and a line for each take', async () => {
    await open('#map');
    const tops = Object.fromEntries(await page.locator('svg.map a.package').evaluateAll((nodes) => nodes.map((held) => [(held as HTMLElement).dataset['key']!, held.getBoundingClientRect()] as const).map(([name, { top, bottom }]) => [name, { top, bottom }] as const)));
    expect(Object.keys(tops).sort()).toEqual(['@t/app', '@t/core', '@t/kit', '@t/lone', 'map-fixture']);
    expect(tops['@t/app']!.bottom).toBeLessThan(tops['@t/kit']!.top);
    expect(tops['@t/kit']!.bottom).toBeLessThan(tops['@t/core']!.top);
    const lines = await page.locator('svg.map path.takes').getAttribute('d');
    expect(lines!.match(/M/gu)).toHaveLength(3);
  });

  it('colours by layer, and the legend counts the packages of each', async () => {
    await open('#map');
    await colour('layer');
    expect(await legend()).toEqual(['layer 31', 'layer 21', 'layer 13']);
  });

  it('colours by what the recorded tests entered, a package with nothing recorded apart from one no test entered', async () => {
    await open('#map');
    await colour('what tests entered');
    expect(await Promise.all(['@t/core', '@t/kit', '@t/app', '@t/lone'].map(bucket))).toEqual(['over 75%', '26–50%', 'no test entered', 'nothing recorded']);
  });

  it('weights the run evidence by regions or recorded file cost and opens the underlying records', async () => {
    await open('#map');
    const evidence = page.getByRole('link', { name: 'Run evidence', exact: true });
    expect(await evidence.count()).toBe(1);
    await evidence.click();
    const tiles = page.getByRole('group', { name: 'Treemap' });
    const picker = page.getByRole('combobox', { name: 'Measure' });
    // A resize redraws every tile, so both are measured in one read.
    const areas = (large: string, small: string) => tiles.evaluate((node, names) => {
      const [a, b] = names.map((name) => {
        const box = node.querySelector(`[aria-label^="${name} "]`)?.getBoundingClientRect();
        return box === undefined ? 0 : box.width * box.height;
      });
      return a! / b!;
    }, [large, small]);
    await tiles.getByRole('button', { name: /^packages\/ · 4 regions · 50% entered \(2 of 4\)$/u }).waitFor();
    await picker.selectOption('cost');
    await tiles.getByRole('button', { name: /^packages\/core\/ · 20 ms$/u }).waitFor();
    await tiles.getByRole('button', { name: /^packages\/ · 25 ms$/u }).click({ position: { x: 5, y: 5 } });
    const inexpensive = tiles.getByRole('button', { name: /^packages\/kit\/ · 5 ms$/u });
    await inexpensive.waitFor();
    await expect.poll(() => areas('packages/core/', 'packages/kit/')).toBeCloseTo(4, 1);
    await tiles.evaluate((node) => { node.setAttribute('style', 'width:26px;height:10px'); });
    await page.waitForFunction(() => Number.parseFloat(document.querySelector<HTMLElement>('.evidence-tile[aria-label*="kit/"]')?.style.width ?? '') < 6);
    const smallWidth = await inexpensive.evaluate((node) => Number.parseFloat((node as HTMLElement).style.width));
    expect((await inexpensive.boundingBox())!.width).toBeCloseTo(smallWidth, 1);
    await tiles.evaluate((node) => node.removeAttribute('style'));
    await picker.selectOption('coverage');
    const kit = tiles.getByRole('button', { name: /^packages\/kit\/ · 2 regions · 50%/u });
    await kit.waitFor();
    await tiles.getByRole('button', { name: /^packages\/core\/ · 1 region/u }).waitFor();
    const app = page.locator('.evidence-data .body .row', { hasText: 'app/' });
    expect(await app.locator('.cell').nth(2).textContent()).toBe('0');
    await expect.poll(() => areas('packages/kit/', 'packages/core/')).toBeCloseTo(2, 1);
    await page.locator('.evidence-data').getByRole('link', { name: 'core/', exact: true }).click();
    await tiles.getByRole('button', { name: /^packages\/core\/src\/ · 1 region/u }).click({ position: { x: 5, y: 5 } });
    const recorded = page.locator('.evidence-data .body .row');
    expect(await recorded.filter({ hasText: 'unknown.ts' }).locator('.cell').nth(1).textContent()).toBe('');
    await page.getByRole('link', { name: 'packages/core/src/index.ts', exact: true }).click();
    await page.locator('h1.title', { hasText: 'packages/core/src/index.ts' }).waitFor();
    await page.goBack();
    await page.getByRole('combobox', { name: 'Measure' }).selectOption('cost');
    const timed = tiles.getByRole('link', { name: /packages\/core\/src\/index.test.ts.*20 ms/u });
    await timed.waitFor();
    const zero = page.locator('.evidence-data .body .row', { hasText: 'zero.test.ts' });
    const untimed = page.locator('.evidence-data .body .row', { hasText: 'untimed.test.ts' });
    expect(await zero.locator('.cell').last().textContent()).toBe('0');
    expect(await untimed.locator('.cell').last().textContent()).toBe('');
    expect(await page.locator('.evidence-data .hint').textContent()).toContain('no recorded reading');
    const costFolder = new URL(page.url()).hash;
    await page.getByRole('link', { name: 'Dependencies', exact: true }).click();
    await page.getByRole('link', { name: 'Run evidence', exact: true }).click();
    await timed.waitFor();
    expect(new URL(page.url()).hash).toBe(costFolder);
    await picker.selectOption('coverage');
    await page.evaluate((hash) => (location.hash = hash), costFolder);
    await timed.click();
    await page.locator('h1.title', { hasText: 'packages/core/src/index.test.ts' }).waitFor();
    await page.evaluate(() => (location.hash = '#evidence-folder/coverage%2Fmissing'));
    await page.getByText('No recorded files in this folder.').waitFor();
  });

  it('colours by what the files are for, one package holding several', async () => {
    await open('#map');
    await colour('role');
    expect(await bucket('@t/core')).toBe('production, test, loose end');
    expect(await bucket('@t/kit')).toBe('production');
    expect(await legend()).toEqual(['production4', 'test1', 'support0', 'loose end1', 'no counted file1']);
  });

  it('selects a package: what it takes and what takes it stay lit, and its recorded files open from there', async () => {
    await open('#map');
    await node('@t/kit').click();
    await page.locator('h1.title', { hasText: '@t/kit' }).waitFor();
    expect(await lit()).toEqual(['@t/app', '@t/core', '@t/kit']);
    const rows = (label: string) => page.locator('section.part', { has: page.locator('h2', { hasText: label }) }).locator('.body .row .cell:first-child').allTextContents();
    expect(await rows('Takes')).toEqual(['@t/core']);
    expect(await rows('Taken by')).toEqual(['@t/app']);
    await page.locator('a.go', { hasText: 'packages/kit/src/index.ts' }).click();
    await page.locator('h1.title', { hasText: 'packages/kit/src/index.ts' }).waitFor();
  });

  it('finds a package as its name is typed', async () => {
    await open('#map');
    await page.locator('input.find').fill('lo');
    expect(await lit()).toEqual(['@t/lone']);
    await page.locator('input.find').fill('');
    expect(await lit()).toHaveLength(5);
  });

  it('says so for a package the map does not hold', async () => {
    await page.evaluate(() => (location.hash = '#package/nothing'));
    await page.locator('main p.empty', { hasText: 'nothing' }).waitFor();
  });

  it('opens on the map alone where nothing is recorded, and says what a recorded run adds', async () => {
    const bare = await showing(`file://${barePath}`);
    expect(await bare.locator('nav.tabs a').allTextContents()).toEqual(['Map']);
    expect(await bare.locator('svg.map a.package').count()).toBe(5);
    expect(await bare.locator('main').textContent()).toContain('Nothing is recorded');
    expect(await bare.locator('.colour button', { hasText: 'what tests entered' }).isDisabled()).toBe(true);
    await bare.locator('.colour button', { hasText: 'this change' }).click();
    expect(await bare.locator('svg.map a.package[data-key="@t/app"]').getAttribute('data-bucket')).toBe('stands on an edited package');
  });

  it('opens a repository of one package on its folders', async () => {
    const solo = await opened(await onePackage());
    expect(await solo.locator('svg.map a.folder').evaluateAll((nodes) => nodes.map((held) => [held.querySelector('.name')!.textContent!, held.getBoundingClientRect().top] as const).sort((a, b) => a[1] - b[1]).map(([name]) => name))).toEqual(['lib/', 'src/']);
    await solo.locator('svg.map a.folder', { hasText: 'lib/' }).click();
    await solo.locator('h1.title', { hasText: 'lib' }).waitFor();
  });

  it('draws the cross-package import the starting file makes and omits imports of unreached files', async () => {
    const scoped = await opened(scopedRoot, { command: 'view', from: START });
    expect(await drawnPackages(scoped)).toEqual(['@t/app', '@t/kit']);
    expect(await startingPackages(scoped).locator('.body .row .cell:first-child').allTextContents()).toEqual(['@t/kit']);
    expect(await scoped.locator('main').textContent()).toContain(START);
    expect(await scoped.locator('main').textContent()).toMatch(/1 file with incomplete import data/u);
    const paths = await scoped.locator('svg.map path.takes').evaluateAll(nodes => nodes.map(node => node.getAttribute('d')).join(''));
    expect(paths.match(/M/gu)).toHaveLength(1);
    await scoped.locator('svg.map a.package[data-key="@t/app"]').click();
    const consumers = scoped.locator('section.part', { has: scoped.getByRole('heading', { name: 'Taken by' }) });
    await consumers.waitFor();
    expect(await consumers.locator('.body .row .cell:first-child').allTextContents()).toEqual(['@t/kit']);
  });

  it('opens a path with a leading dot segment', async () => {
    const scoped = await opened(scopedRoot, { command: 'view', from: `./${START}` });
    expect(await drawnPackages(scoped)).toEqual(['@t/app', '@t/kit']);
    await expect(viewOutput({ command: 'view', from: `missing/../${START}` }, scopedRoot)).rejects.toThrow(/not found/u);
  });

  it('returns to Map when Back restores the scoped report’s empty address', async () => {
    const scoped = await opened(scopedRoot, { command: 'view', from: START });
    await scoped.getByRole('link', { name: 'Overview', exact: true }).click();
    await scoped.goBack();
    await scoped.locator('svg.map').waitFor({ timeout: 1000 });
    expect(await scoped.locator('nav.tabs a[aria-current="page"]').textContent()).toBe('Map');
  });

  it('layers the packages by the imports the starting file actually reaches', async () => {
    const scoped = await opened(scopedRoot, { command: 'view', from: START });
    await scoped.getByRole('group', { name: 'colour by' }).getByRole('button', { name: 'layer', exact: true }).click();
    const packages = scoped.locator('svg.map a.package');
    expect(await packages.evaluateAll((nodes) => Object.fromEntries(
      nodes.map((node) => [node.getAttribute('data-key'), node.getAttribute('data-bucket')]),
    ))).toEqual({ '@t/kit': 'layer 2', '@t/app': 'layer 1' });
    expect(await startingPackages(scoped).locator('.body .row .cell:nth-child(2)').allTextContents()).toEqual(['2']);
  });

  it('marks a type-only crossing on the connector and on both package pages', async () => {
    const root = await mappedWorkspace({
      [START]: "import type { Config } from '../../../app/src/config.js';\nimport type { Core } from '../../../core/src/index.js';\nimport './check.js';\nexport type Tool = Config & Core;\n",
      'packages/kit/src/tool/check.ts': "import { core } from '@t/core';\nexport const checked = core();\n",
      'packages/app/src/config.ts': 'export type Config = { enabled: boolean };\n',
      'packages/core/src/index.ts': 'export const core = () => 1;\nexport type Core = { id: string };\n',
    });
    const scoped = await opened(root, { command: 'view', from: START });
    const paths = await scoped.locator('svg.map path.takes').evaluateAll((nodes) =>
      nodes.map((node) => [getComputedStyle(node).strokeDasharray !== 'none', node.getAttribute('d')?.match(/M/gu)?.length]));
    expect(paths).toEqual(expect.arrayContaining([[true, 1], [false, 1]]));
    expect(await scoped.locator('.legend li', { hasText: 'Type only' }).count()).toBe(1);

    const visit = async (name: string) => {
      await scoped.evaluate((name) => { location.hash = `#package/${encodeURIComponent(name)}`; }, name);
      await scoped.getByRole('heading', { name, exact: true }).waitFor();
    };
    const relationships = (heading: RegExp) => scoped.locator('section.part', { has: scoped.getByRole('heading', { name: heading }) }).locator('.body .row');
    await visit('@t/kit');
    expect(await relationships(/^Takes\b/u).filter({ hasText: '@t/app' }).textContent()).toContain('Type only');
    expect(await relationships(/^Takes\b/u).filter({ hasText: '@t/core' }).textContent()).not.toContain('Type only');
    await visit('@t/app');
    expect(await relationships(/^Taken by\b/u).filter({ hasText: '@t/kit' }).textContent()).toContain('Type only');
  });

  it('starts at every file under a directory and refuses an unknown path', async () => {
    const scoped = await opened(scopedRoot, { command: 'view', from: 'packages/kit/src/tool/' });
    expect(await drawnPackages(scoped)).toEqual(['@t/app', '@t/core', '@t/kit']);
    expect(await scoped.locator('main').textContent()).toMatch(/2 files with incomplete import data/u);
    await expect(viewOutput({ command: 'view', from: 'missing/' }, scopedRoot)).rejects.toThrow(/missing.*not found/u);
  });

  it('lists starting package owners from the highest layer down and opens one', async () => {
    const scoped = await opened(scopedRoot, { command: 'view', from: 'packages/' });
    const starting = startingPackages(scoped);
    expect(await starting.locator('.body .row .cell:first-child').allTextContents()).toEqual(['@t/app', '@t/kit', '@t/core', '@t/lone']);
    const layers = (await starting.locator('.body .row .cell:nth-child(2)').allTextContents()).map(Number);
    expect(layers).toEqual([...layers].sort((a, b) => b - a));
    await starting.getByRole('link', { name: '@t/app', exact: true }).click();
    await scoped.getByRole('heading', { name: '@t/app', exact: true }).waitFor();
  });

  it('asked the network for nothing but its own file', () => {
    expect(requests.filter((url) => !url.startsWith('file://'))).toEqual([]);
  });

  it('starts the live Map at workspace members and follows their imports outside the workspace', async () => {
    const packageFile = (name: string) => JSON.stringify({ name, exports: './src/index.ts' });
    const root = await mappedWorkspace({
      'package.json': JSON.stringify({ private: true }),
      'pnpm-workspace.yaml': "packages: ['packages/*', '!packages/outer', 'packages/outer/member']",
      'packages/outer/package.json': packageFile('@outside/outer'),
      'packages/outer/member/package.yaml': 'name: yaml-member',
      'packages/outer/member/__fixtures__/isolated/package.yaml': 'name: fixture-yaml',
      'packages/outer/member/__fixtures__/isolated/src/index.ts': "export { api } from '../../../../../../outside/yaml-unused/src/index.js';",
      'outside/yaml-unused/package.json': packageFile('@outside/yaml-unused'),
      'outside/yaml-unused/src/index.ts': 'export const api = 1;',
      'packages/outer/member/src/index.ts': "export { api } from '../../../../outside/yaml-api/src/index.js';",
      'outside/yaml-api/package.json': packageFile('@outside/yaml-api'),
      'outside/yaml-api/src/index.ts': 'export const api = 1;',
      'bootstrap.ts': "export { boot } from './outside/root-api/src/index.js';",
      'outside/root-api/package.json': packageFile('@outside/root-api'),
      'outside/root-api/src/index.ts': 'export const boot = 1;',
      'packages/kit/src/index.ts': "export { api as kit } from '../../../outside/api/src/index.js';",
      'packages/kit/__fixtures__/isolated/package.json': packageFile('fixture-near'),
      'packages/kit/__fixtures__/isolated/src/index.ts': 'export const fixture = 1;',
      'outside/api/package.json': packageFile('@outside/api'),
      'outside/api/src/index.ts': 'export const api = () => 1;',
      'outside/api/src/unreached.ts': "export { unused } from '../../unused/src/index.js';",
      'outside/unused/package.json': packageFile('@outside/unused'),
      'outside/unused/src/index.ts': 'export const unused = 1;',
    });
    const held = await serveLiveView({ command: 'view live' }, root);
    try {
      const expected = ['@outside/api', '@outside/root-api', '@outside/yaml-api', '@t/app', '@t/core', '@t/kit', '@t/lone', 'yaml-member'];
      const all = [...expected, '@outside/outer', '@outside/unused', '@outside/yaml-unused', 'fixture-near', 'fixture-yaml'].sort();
      const live = await showing(held.url);
      expect(await drawnPackages(live)).toEqual(all);
      const chooseWorkspace = live.getByRole('button', { name: 'Workspace', exact: true });

      commitTo(root, 'pnpm-workspace.yaml', "packages: ['packages/*', 'outside/*']");
      await chooseWorkspace.click();
      await expect.poll(() => drawnPackages(live)).toEqual(expected);
      expect(await startingPackages(live).locator('.body .row .cell:first-child').allTextContents())
        .toEqual(['@t/app', '@t/kit', 'yaml-member', '@t/core', '@t/lone']);

      await live.getByRole('button', { name: 'Show Map' }).click();
      await expect.poll(() => drawnPackages(live)).toEqual(all);

      await chooseWorkspace.click();
      await expect.poll(() => drawnPackages(live)).toEqual(expected);
      expect(await chooseWorkspace.getAttribute('aria-pressed')).toBe('true');
    } finally {
      await held.close();
    }
  });

  it('switches saved and typed starts in the live Map document', async () => {
    const start = 'packages/kit/src/with\nline.ts';
    const typed = 'packages/app/src/tool-entry.ts';
    const initial = 'packages/kit/src/initial\nline.ts';
    const root = await mappedWorkspace({
      'variance.config.json': JSON.stringify({ view: { lenses: { Toolkit: start, 'Leading space': ' entry/index.ts' } } }),
      ' entry/index.ts': "export { kit } from '../packages/kit/src/index.js';",
      'entry/index.ts': 'export const alternate = 0;',
      [typed]: "export { kit } from '@t/kit';",
      [initial]: "export { kit } from './index.js';",
      'packages/kit/src/initialline.ts': 'export const alternate = 0;',
      [start]: "export { kit } from './index.js';",
      'packages/kit/src/withline.ts': 'export const alternate = 0;',
    });
    const held = await serveLiveView({ command: 'view live', from: initial }, root);
    try {
      const live = await showing(held.url);
      const submit = live.getByRole('button', { name: 'Show Map' });
      const initialPackages = ['@t/core', '@t/kit'];
      expect(await drawnPackages(live)).toEqual(initialPackages);
      const response = live.waitForResponse((response) => new URL(response.url()).pathname === '/map');
      await submit.click();
      expect(new URL((await response).url()).searchParams.get('from')).toBe(initial);
      const whole = ['@t/app', '@t/core', '@t/kit', '@t/lone', 'map-fixture'];
      const starts = startingPackages(live).locator('.body .row .cell:first-child');
      await live.evaluate(() => { document.body.dataset['sameDocument'] = 'yes'; });

      await live.getByLabel('Map lens').selectOption({ label: 'Leading space' });
      await expect.poll(() => drawnPackages(live)).toEqual(['@t/core', '@t/kit', 'map-fixture']);

      await live.getByLabel('Map lens').selectOption({ label: 'Toolkit' });
      await expect.poll(() => drawnPackages(live)).toEqual(['@t/core', '@t/kit']);

      expect(await starts.allTextContents()).toEqual(['@t/kit']);

      const path = live.getByRole('searchbox', { name: 'Start from' });
      await path.fill(typed);
      await submit.click();
      await expect.poll(() => drawnPackages(live)).toEqual(['@t/app', '@t/core', '@t/kit']);

      expect(await starts.allTextContents()).toEqual(['@t/app']);

      await path.fill('packages/missing/');
      await submit.click();
      await live.getByRole('status').filter({ hasText: /not found/u }).waitFor();
      expect(await drawnPackages(live)).toEqual(['@t/app', '@t/core', '@t/kit']);

      await path.fill('');
      await submit.click();
      await expect.poll(() => drawnPackages(live)).toEqual(whole);
      expect(await live.locator('body').getAttribute('data-same-document')).toBe('yes');
    } finally {
      await held.close();
    }
  });
});

function drawnPackages(page: Page): Promise<string[]> {
  return page.locator('svg.map a.package').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-key') ?? '').sort());
}

function startingPackages(page: Page) {
  return page.locator('section.part', { has: page.getByRole('heading', { name: 'Starting packages' }) });
}
