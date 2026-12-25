import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, webkit } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// One spec on a desktop and on phones, accepted once and then run again with a
// style that applies on some of them. Each run is Playwright's own command.
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixture = resolve(here, '../test/fixtures/device-profiles');
const directories: string[] = [];

const BROWSER_AVAILABLE = existsSync(chromium.executablePath());
const IPHONE = existsSync(webkit.executablePath()) ? ['iphone-15'] : [];
const PHONES = [...IPHONE, 'pixel-7', 'pixel-7-landscape'];
const EVERY = ['desktop', ...PHONES];
const PER_PROJECT = { BASELINE_PATH: '{project}/{title}/{name}-{engine}' };

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/playwright-test device profiles: skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
} else if (IPHONE.length === 0) {
  console.warn(
    '\npackages/playwright-test device profiles: the iPhone is left out.' +
      '\n  no WebKit — npx playwright install webkit\n',
  );
}

afterAll(async () => {
  await Promise.all(directories.map((directory) => rm(directory, { recursive: true, force: true })));
});

async function directory(): Promise<string> {
  const made = await mkdtemp(join(tmpdir(), 'variance-authority-device-profiles-'));
  directories.push(made);
  return made;
}

interface Answer {
  readonly project: string;
  readonly name: string;
  readonly verdict: string;
}

/** What every test of one run of the suite answered. */
async function answers(
  baselines: string,
  update: 'all' | 'changed' | 'none',
  env: NodeJS.ProcessEnv,
  only: readonly string[] = [],
): Promise<readonly Answer[]> {
  const said = await directory();
  await promisify(execFile)(
    process.execPath,
    [
      resolve(repository, 'node_modules/@playwright/test/cli.js'),
      'test',
      '--config',
      resolve(fixture, 'playwright.config.mjs'),
      `--update-snapshots=${update}`,
      ...only.map((project) => `--project=${project}`),
      '--output',
      join(said, 'output'),
    ],
    {
      cwd: fixture,
      env: { ...process.env, VARIANCE_AUTHORITY_BASELINES: baselines, ANSWERS: join(said, 'answers'), ...env },
    },
  );
  const lines = (await readFile(join(said, 'answers'), 'utf8')).trim().split('\n');
  return lines.map((line) => JSON.parse(line) as Answer);
}

/** The projects whose test `name` answered `verdict`. */
function projects(said: readonly Answer[], name: string, verdict: string): readonly string[] {
  return said.filter((one) => one.name === name && one.verdict === verdict).map(({ project }) => project).sort();
}

describe.runIf(BROWSER_AVAILABLE)('a spec run on a desktop and on phones', () => {
  let baselines = '';
  let regressed: readonly Answer[] = [];

  beforeAll(async () => {
    baselines = await directory();
    await answers(baselines, 'all', PER_PROJECT);
    regressed = await answers(baselines, 'none', { ...PER_PROJECT, REGRESSED: '1' });
  }, 120_000);

  it('keeps a baseline for each, at the density of its screen', async () => {
    const kept = (await readdir(baselines, { recursive: true })).filter((name) => /as-it-was-\w+\.json$/.test(name));
    const scales = await Promise.all(
      kept.map(async (name) => {
        const { identity } = JSON.parse(await readFile(join(baselines, name), 'utf8')) as {
          identity: { engine: string; deviceScaleFactor: number };
        };
        return [name.split('/')[0], identity.engine.split('@')[0], identity.deviceScaleFactor];
      }),
    );
    expect(scales.sort()).toEqual([
      ['desktop', 'chromium', 1],
      ...IPHONE.map((name) => [name, 'webkit', 3]),
      ['pixel-7', 'chromium', 2.625],
      ['pixel-7-landscape', 'chromium', 2.625],
    ]);
  });

  it('finds nothing changed on any of them when nothing was', () => {
    expect(projects(regressed, 'as it was', 'unchanged')).toEqual(EVERY);
  });

  it.each([
    ['touch screens', PHONES],
    ['dense screens', PHONES],
    ['narrow windows', [...IPHONE, 'pixel-7']],
    ['phones on their side', ['pixel-7-landscape']],
    ['wide windows', ['desktop']],
    ['a page after a tap', PHONES],
  ])('finds a style meant for %s where it applies, and nowhere else', (name, where) => {
    expect(projects(regressed, name, 'changed')).toEqual(where);
    expect(projects(regressed, name, 'unchanged')).toEqual(EVERY.filter((project) => !where.includes(project)));
  });

  it('approves the images of one phone and leaves the others failing', async () => {
    const approved = await directory();
    await cp(baselines, approved, { recursive: true });
    const regression = { ...PER_PROJECT, REGRESSED: '1' };
    await answers(approved, 'changed', regression, ['pixel-7']);
    const said = await answers(approved, 'none', regression);
    expect(projects(said, 'touch screens', 'unchanged')).toEqual(['desktop', 'pixel-7']);
    expect(projects(said, 'touch screens', 'changed')).toEqual([...IPHONE, 'pixel-7-landscape']);
  }, 120_000);

  it('refuses the run when the projects would share one baseline', async () => {
    await expect(answers(await directory(), 'all', {})).rejects.toMatchObject({
      stdout: expect.stringContaining('{project}') as string,
    });
  }, 120_000);
});
