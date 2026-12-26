/// <depends path="../../../docs/mobile-visual-testing.md" />
/// <depends path="./index.ts" />
/// <depends path="../../png/src/index.ts" />
/// <depends path="../../store/src/durable.ts" />
/// <depends path="../../store/src/keep.ts" />
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { fencesIn } from '../../../tools/markdown.js';
import { screenshot } from './__fixtures__/screenshot.js';

/**
 * The script the mobile guide has a reader save as `compare-screen.mjs`, taken
 * from the page and run as the page says to.
 */

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const GUIDE = 'docs/mobile-visual-testing.md';

let directory = '';

/** A screen with a bar `height` pixels tall. */
const screen = (height: number) =>
  screenshot((_, y) => (y < height ? [0, 0, 0] : [255, 255, 255]), { width: 60, height: 100 });

const compare = (...argv: readonly string[]) =>
  spawnSync(process.execPath, ['compare-screen.mjs', ...argv], { cwd: directory, encoding: 'utf8' });

beforeAll(async () => {
  // Inside the package, so the script's imports resolve as an installed project's do.
  const cache = join(PACKAGE, 'node_modules', '.cache');
  await mkdir(cache, { recursive: true });
  directory = await mkdtemp(join(cache, 'native-screenshot-guide-'));
  const script = fencesIn(GUIDE).find(({ lang, code }) => lang === 'js' && code.includes('observeCaptureAgainstBaseline'))?.code;
  if (script === undefined) throw new Error(`${GUIDE} has no compare-screen.mjs`);
  await writeFile(join(directory, 'compare-screen.mjs'), script);
  await writeFile(join(directory, 'checkout.png'), screen(20));
  await writeFile(join(directory, 'regressed.png'), screen(40));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

it('approves a screenshot, passes on the same screen, and fails on a changed one or another phone', () => {
  expect(compare('checkout.png', 'pixel-7', 'checkout')).toMatchObject({ status: 1, stderr: '' });
  expect(compare('checkout.png', 'pixel-7', 'checkout', '--accept')).toMatchObject({ status: 0, stderr: '' });
  expect(compare('checkout.png', 'pixel-7', 'checkout')).toMatchObject({
    status: 0,
    stdout: 'checkout: unchanged — no pixels differ\n',
  });

  const regressed = compare('regressed.png', 'pixel-7', 'checkout');
  expect(regressed.status).toBe(1);
  expect(regressed.stdout).toContain('checkout: changed');

  const other = compare('checkout.png', 'iphone-15', 'checkout');
  expect(other.status).toBe(1);
  expect(other.stdout).toContain('checkout: new');
});
