import { existsSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, webkit, type Browser, type BrowserType, type BrowserContextOptions, type Page, type TestInfo } from '@playwright/test';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { imageSize } from '@variance-authority/png/header';
import { CHROMIUM_RASTER_ARGS, observe, type MaterializationOptions } from './index.js';

function installed(type: BrowserType): boolean {
  try {
    return existsSync(type.executablePath());
  } catch {
    return false;
  }
}

const BROWSER_AVAILABLE = installed(chromium);

if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/playwright-test device emulation: skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

const WINDOW = { width: 390, height: 844 };
const TOUCH: BrowserContextOptions = { viewport: WINDOW, hasTouch: true, isMobile: true };

// No viewport meta, on purpose: under `isMobile` the page lays out at 980 px
// inside the 390 px window, so the narrow-screen rule does not apply there, and
// the button is taller on a coarse pointer. The dark rule moves the size, so a
// baseline painted in the other scheme is caught by its height.
const PAGE = `<style>
  button { padding: 4px; font: 16px sans-serif; }
  @media (pointer: coarse) { button { padding: 20px; } }
  @media (prefers-color-scheme: dark) { main { padding-top: 40px; } }
  @media (max-width: 600px) { main { padding-bottom: 30px; } }
</style><main id="subject"><button>Pay</button></main>`;

let browser: Browser | undefined;

beforeAll(async () => {
  if (BROWSER_AVAILABLE) {
    browser = await chromium.launch({ headless: true, args: [...CHROMIUM_RASTER_ARGS] });
  }
});

afterAll(async () => {
  await browser?.close();
});

function info(): TestInfo {
  return {
    titlePath: ['device emulation', 'pay'],
    config: { updateSnapshots: 'all' },
    // No scheme and no scale: what a spec sets with `test.use` is not here.
    project: { use: {} },
  } as unknown as TestInfo;
}

/** The accepted baseline's size and recorded density, from the one image the store keeps for the subject. */
async function storedIn(root: string): Promise<{ stored: { width: number; height: number }; density: number }> {
  const entries = await readdir(root, { recursive: true });
  const images = entries.filter((entry) => entry.endsWith('.webp'));
  expect(images).toHaveLength(1);
  const sidecar = JSON.parse(await readFile(join(root, images[0]!.replace(/\.webp$/, '.json')), 'utf8')) as {
    identity: { deviceScaleFactor: number };
  };
  return {
    stored: imageSize(await readFile(join(root, images[0]!)))!,
    density: sidecar.identity.deviceScaleFactor,
  };
}

/**
 * Accept one baseline of the subject on a page opened with `options`. `drawn` is
 * the box the page gave the subject, in the pixels of its own density.
 */
async function acceptedOn(
  options: BrowserContextOptions,
  { before, after, materialization, within = browser! }: {
    before?: (page: Page) => Promise<void>;
    after?: (page: Page) => Promise<void>;
    materialization?: MaterializationOptions;
    within?: Browser;
  } = {},
): Promise<{ drawn: { width: number; height: number }; stored: { width: number; height: number }; density: number }> {
  const baselines = await mkdtemp(join(tmpdir(), 'variance-device-emulation-'));
  const page = await within.newPage(options);
  try {
    await page.setContent(PAGE);
    await before?.(page);
    const locator = page.locator('#subject');
    const box = (await locator.boundingBox())!;
    const scale = options.deviceScaleFactor ?? 1;
    await observe(page, locator, info(), {
      baselines,
      subjectId: 'device-emulation/pay',
      ...(materialization === undefined ? {} : { materialization }),
    });
    await after?.(page);
    return {
      drawn: { width: Math.round(box.width * scale), height: Math.round(box.height * scale) },
      ...(await storedIn(baselines)),
    };
  } finally {
    await page.close();
    await rm(baselines, { recursive: true, force: true });
  }
}

const IN_PLACE: MaterializationOptions = {
  kind: 'in-place',
  browser: { headless: true, launchArgs: CHROMIUM_RASTER_ARGS },
};

const chromium_ = BROWSER_AVAILABLE ? describe : describe.skip;

chromium_('a page the suite opened with device emulation', () => {
  it('leaves a desktop baseline painted without the rules its stylesheet keeps for touch', async () => {
    const { drawn, stored } = await acceptedOn({ viewport: WINDOW });
    expect(stored).toEqual(drawn);
  });

  it('leaves a touch baseline with the rules for the width the page laid out at, not the window it was given', async () => {
    const { drawn, stored } = await acceptedOn(TOUCH);
    expect(drawn.width).toBeGreaterThan(WINDOW.width);
    expect(stored).toEqual(drawn);
  });

  it.each([['deferred', { kind: 'deferred' }], ['in-place', IN_PLACE]] as const)(
    'leaves a baseline, %s, in the scheme and at the density the page has, when the project names neither',
    async (_, materialization) => {
      const { drawn, stored, density } = await acceptedOn(
        { viewport: WINDOW, deviceScaleFactor: 2, colorScheme: 'dark' },
        { materialization },
      );
      // The dark rule applied, so a light baseline would be 80 px shorter.
      expect(drawn.height).toBeGreaterThan(140);
      expect(stored).toEqual(drawn);
      expect(density).toBe(2);
    },
  );

  it('leaves a baseline in the scheme the test switched the page to', async () => {
    const { drawn, stored } = await acceptedOn(
      { viewport: WINDOW },
      { before: (page) => page.emulateMedia({ colorScheme: 'dark' }) },
    );
    expect(drawn.height).toBeGreaterThan(70);
    expect(stored).toEqual(drawn);
  });

  it('keeps the page on its touch rules when a subject wider than the window is photographed in place', async () => {
    let coarse: boolean | undefined;
    const { drawn } = await acceptedOn(TOUCH, {
      materialization: IN_PLACE,
      after: async (page) => {
        coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
      },
    });
    expect(drawn.width).toBeGreaterThan(WINDOW.width);
    expect(coarse).toBe(true);
  });

  it('records the density a device declares, not the 32-bit fraction the window answers with', async () => {
    const { density } = await acceptedOn({ ...TOUCH, deviceScaleFactor: 2.63 });
    expect(density).toBe(2.63);
  });
});

describe.runIf(installed(webkit))('a phone page Playwright opened in WebKit', () => {
  it.each([['deferred', { kind: 'deferred' }], ['in-place', IN_PLACE]] as const)(
    'leaves a baseline, %s, at the density of the phone when the page is zoomed out to fit its window',
    async (_, materialization) => {
      // Another engine is another process: the browser this file holds cannot serve it.
      const phone = await webkit.launch();
      try {
        const { stored, density } = await acceptedOn(
          { ...TOUCH, deviceScaleFactor: 3 },
          { materialization, within: phone },
        );
        expect(density).toBe(3);
        // Laid out 980 px wide, less the body's margins, at three pixels each.
        expect(stored.width).toBe(964 * 3);
      } finally {
        await phone.close();
      }
    },
  );
});
