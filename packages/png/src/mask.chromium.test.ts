import { existsSync, readFileSync } from 'node:fs';
import { chromium, type Browser } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { differencePixels } from './mask.js';

const READY = existsSync(chromium.executablePath());
const live = READY ? describe : describe.skip;

if (!READY) {
  console.warn(
    '\npackages/png: the mask in a browser skipped.\n  no browser — npx playwright install chromium\n',
  );
}

const ORIGIN = 'http://png.test';
const PACKAGES = new URL('../../', import.meta.url);

/** What each bare import of the built package names, as a page's import map. */
function importMap(): Record<string, string> {
  const imports: Record<string, string> = {};
  for (const name of ['core', 'raster']) {
    const { exports } = JSON.parse(readFileSync(new URL(`${name}/package.json`, PACKAGES), 'utf8')) as {
      exports: Record<string, { default?: string }>;
    };
    for (const [path, { default: file }] of Object.entries(exports)) {
      if (file === undefined) continue;
      imports[`@variance-authority/${name}${path.slice(1)}`] = `${ORIGIN}/${name}/${file.slice(2)}`;
    }
  }
  return imports;
}

/** A pair a banner moved apart, with one recoloured block below it. */
function pair() {
  const width = 64;
  const draw = (height: number, banner: number, block: number) => {
    const data = new Uint8Array(width * height * 4).fill(255);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const row = y - banner;
        const at = (y * width + x) * 4;
        if (row < 0) data.set([20, 80, 200], at);
        else if (row >= 40 && row < 48 && x >= 8 && x < 24) data.set([block, 90, 90], at);
        else if ((x * 7 + row * row) % 11 < 4) data.set([row, 60, 60], at);
      }
    }
    return { width, height, data };
  };
  return { before: draw(120, 0, 30), after: draw(136, 16, 220) };
}

live('the mask in a browser', () => {
  let browser: Browser;

  // One browser and one page for the file. They are not leased from
  // `@variance-authority/playwright`, which depends on this package.
  beforeAll(async () => {
    browser = await chromium.launch({ headless: true });
  });

  afterAll(async () => {
    await browser?.close();
  });

  it('is the one Node draws, pixel for pixel', async () => {
    const page = await browser.newPage();
    await page.route(`${ORIGIN}/**`, async (route) => {
      const path = new URL(route.request().url()).pathname.slice(1);
      if (path === '') {
        const map = JSON.stringify({ imports: importMap() });
        await route.fulfill({
          contentType: 'text/html',
          body: `<script type="importmap">${map}</script>
            <script type="module">import * as mask from '${ORIGIN}/png/dist/mask.js'; window.mask = mask;</script>`,
        });
      } else {
        await route.fulfill({ contentType: 'text/javascript', body: readFileSync(new URL(path, PACKAGES), 'utf8') });
      }
    });
    await page.goto(`${ORIGIN}/`);

    const { before, after } = pair();
    const sent = [before, after].map((image) => ({ ...image, data: [...image.data] }));
    const drawn = await page.evaluate(
      (images) => {
        const { mask } = window as unknown as { mask: typeof import('./mask.js') };
        const [from, to] = images.map((image) => ({ ...image, data: new Uint8Array(image.data) }));
        const { width, height, changed, data } = mask.differencePixels(from!, to!);
        return { width, height, changed, data: [...data] };
      },
      sent,
    );

    const { width, height, changed, data } = differencePixels(before, after);
    expect(changed).toBeGreaterThan(0);
    expect(drawn).toEqual({ width, height, changed, data: [...data] });

    const unchanged = await page.evaluate((image) => {
      const { mask } = window as unknown as { mask: typeof import('./mask.js') };
      const same = () => ({ ...image, data: new Uint8Array(image.data) });
      return mask.differencePixels(same(), same()).changed;
    }, sent[0]!);
    expect(unchanged).toBe(0);
  });
});
