/**
 * The renderer a test's document is painted by, chosen by the page it came from,
 * and the timezone that page opens in when the suite declares none.
 *
 * The renderer runs the page's scripts and lays its text out again, so it must
 * agree with the page on engine, timezone and locale. Renderers are one per
 * worker for each of those, never one per test: a launch costs two orders of
 * magnitude more than a warm render (journal 0007).
 */

import type {
  Fixtures,
  Page,
  PlaywrightTestArgs,
  PlaywrightTestOptions,
  PlaywrightWorkerArgs,
} from '@playwright/test';
import type { PageRegion } from '@variance-authority/core/format';
import { pinnedRegion } from '@variance-authority/playwright';
import { createPlaywrightRenderer, type BrowserEngine } from '@variance-authority/playwright/renderer';
import type { Renderer } from '@variance-authority/raster';
import { regionOf } from './in-place.js';

/** What a page's document is painted in: the page's own region and engine. */
export interface PagePainting extends Required<PageRegion> {
  /** The engine the page is open in. Absent when Playwright names no browser for it; Chromium paints then. */
  readonly browser?: BrowserEngine;
}

/** Renderers a worker holds, one for each engine, timezone and locale its pages ran in. */
export interface RendererPool {
  /** The renderer that paints as `painting` says, launched the first time it is asked for. */
  readonly for: (painting: PagePainting) => Promise<Renderer>;
}

/**
 * The engine, timezone and locale `page` runs in, which are the ones its document
 * is painted in. The page is asked because a test sets its own region, with
 * `test.use({ timezoneId })`, and a worker fixture cannot read a test's options.
 * {@link regionOf} answers the environment key too: one owner for both.
 */
export async function paintingOf(page: Page): Promise<PagePainting> {
  const browser = page.context().browser()?.browserType().name() as BrowserEngine | undefined;
  return { ...(await regionOf(page)), ...(browser === undefined ? {} : { browser }) };
}

export interface VarianceRendererFixtures {
  /** The renderer this test's page is painted by: the one for the engine, timezone and locale the page runs in. */
  readonly varianceRenderer: Renderer;
}

export interface VarianceRendererWorkerFixtures {
  /** The worker's renderers, closed when the worker is. */
  readonly varianceRenderers: RendererPool;
}

export const varianceRendererFixtures: Fixtures<
  VarianceRendererFixtures,
  VarianceRendererWorkerFixtures,
  PlaywrightTestArgs & PlaywrightTestOptions,
  PlaywrightWorkerArgs
> = {
  // Depends on its own name, so it receives the value Playwright resolved —
  // `use`, a project's `use`, or `contextOptions` — and pins only its absence.
  // Unpinned, a page opens in the host's timezone, and a laptop and a CI runner
  // would carry different keys. `locale` already defaults to `en-US`.
  timezoneId: async ({ timezoneId }, use) => {
    await use(timezoneId ?? pinnedRegion({}).timezoneId);
  },

  varianceRenderers: [
    // Playwright reads this parameter's destructured names to discover a
    // fixture's dependencies, and rejects a parameter it cannot destructure. An
    // empty pattern is how "depends on nothing" is spelled.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const launched = new Map<string, Promise<Renderer>>();
      await use({
        for: (painting) => {
          const key = [painting.browser, painting.timezoneId, painting.locale].join('\u0000');
          let renderer = launched.get(key);
          if (renderer === undefined) {
            renderer = createPlaywrightRenderer(painting);
            launched.set(key, renderer);
          }
          return renderer;
        },
      });
      await Promise.all([...launched.values()].map(async (renderer) => (await renderer).close()));
    },
    { scope: 'worker' },
  ],

  varianceRenderer: async ({ page, varianceRenderers }, use) => {
    await use(await varianceRenderers.for(await paintingOf(page)));
  },
};
