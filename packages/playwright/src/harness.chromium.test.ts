import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { captureOnce, fetchModules, unserved } from '@variance-authority/playwright';
import { AGENT_GLOBAL } from './agent.js';
import { createHarness, type Harness, type HarnessOptions } from './harness.js';
import { CHROMIUM_RASTER_ARGS } from './renderer.js';

/**
 * The harness's own tests, with no corpus in sight.
 *
 * The agent injected here is a dozen lines of hand-written JavaScript rather than
 * the kitchen-sink bundle, and deliberately so: this file must fail when the
 * *harness* is wrong, not when a fixture is. It also demonstrates the contract a
 * caller has to satisfy, which is the only documentation of that contract that
 * cannot go stale.
 *
 * Skipped rather than failed when Chromium is not downloaded. A machine with no
 * browser has not disproved anything, and a red suite that means "run
 * `npx playwright install chromium`" trains people to ignore red suites.
 */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

const VIEWPORT = { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' } as const;

/**
 * A minimal page agent.
 *
 * `renders` counts calls in page scope, so it survives a `page.evaluate` but not
 * a navigation — which is exactly the property the persistence test needs.
 */
const STUB_AGENT = `
(() => {
  let renders = 0;
  window[${JSON.stringify(AGENT_GLOBAL)}] = {
    capture(request) {
      renders += 1;
      const host = document.createElement('div');
      host.textContent = request.subject + '/' + request.variant;
      document.body.appendChild(host);
      const rect = host.getBoundingClientRect();
      host.remove();
      return JSON.stringify({
        captureVersion: 1,
        subject: { id: request.subjectId, kind: 'fixture' },
        profile: { id: 'chromium', ariaTree: true, declaredStyle: true, computedStyle: true, layout: true, raster: true },
        environment: {
          profile: 'chromium',
          engine: request.engine,
          viewport: request.viewport,
          fonts: request.fonts ?? [],
          conditions: { renders: renders },
          assets: {},
        },
        root: { tag: 'div', attributes: {}, matchedRules: [], rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height }, children: [] },
        inheritedSeed: {},
        diagnostics: [],
      });
    },
  };
})();
`;

const OPTIONS: HarnessOptions = {
  url: 'about:blank',
  bundle: STUB_AGENT,
  viewport: VIEWPORT,
  fonts: ['Stub/400/normal/0'],
};

describe('fetchModules', () => {
  it('uses the page for module bytes and treats a closed page as absent', async () => {
    const evaluate = vi
      .fn()
      .mockResolvedValueOnce('export function Button() {}')
      .mockRejectedValueOnce(new Error('page closed'));
    const fetch = fetchModules({ evaluate } as never);

    await expect(fetch('http://localhost:6006/src/Button.tsx')).resolves.toBe(
      'export function Button() {}',
    );
    await expect(fetch('http://localhost:6006/src/Missing.tsx')).resolves.toBeNull();
    expect(evaluate).toHaveBeenCalledTimes(2);
  });
});

describe.skipIf(!BROWSER_AVAILABLE)('createHarness', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await createHarness(OPTIONS);
  });

  afterAll(async () => {
    await harness?.close();
  });

  it('names the engine so it can enter the environment key', () => {
    expect(harness.engine).toMatch(/^chromium@\d+\./);
  });

  it('keeps one page across subjects rather than reloading', async () => {
    // The claim is about *cost*, so it has to be tested by observing that page
    // state survived — not by counting navigations, which a caller cannot see.
    // `renders` lives in the agent's closure and a reload would reset it to 1.
    await harness.capture('alpha', 'base');
    const second = await harness.capture('beta', 'base');

    expect(second.environment.conditions['renders']).toBe(2);

    const third = await harness.capture('gamma', 'base');
    expect(third.environment.conditions['renders']).toBe(3);
  });

  it('returns a capture that survived a text transport', async () => {
    const capture = await harness.capture('alpha', 'base');

    // Not a tautology even though the agent stringifies: this asserts the value
    // the harness *hands back* is still plain data. ADR-0002's sub-renderer may
    // sit behind a pipe or an HTTP hop, so a capture that only survives a
    // structured clone is a capture that only works in-process.
    expect(() => JSON.parse(JSON.stringify(capture))).not.toThrow();
    expect(JSON.parse(JSON.stringify(capture))).toEqual(capture);
    expect(capture.profile.id).toBe('chromium');
  });

  it('closes the browser after one capture', async () => {
    const capture = await captureOnce(OPTIONS, 'one-shot', 'base');

    expect(capture.subject.id).toBe('fixture:one-shot');
    expect(capture.profile.id).toBe('chromium');
  });

  it('observes real geometry, which is the whole reason this profile exists', async () => {
    const capture = await harness.capture('alpha', 'base');
    expect(capture.root.rect?.width).toBeGreaterThan(0);
  });

  it('reports nothing on the page console', () => {
    expect(harness.pageErrors()).toEqual([]);
  });

  it('reads the clock in UTC and formats for en-US when the run declares neither', async () => {
    // The host's timezone and language are what a page gets otherwise, and a date
    // formatted with neither named renders a different string on every machine.
    expect(await harness.page.evaluate(regionOf)).toEqual({ timeZone: 'UTC', language: 'en-US' });
  });
});

const regionOf = () => ({
  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  language: navigator.language,
});

describe.skipIf(!BROWSER_AVAILABLE)('createHarness — text settings', () => {
  it('lays text out under the flags the renderer paints it with', async () => {
    // Hinting moves glyph advances wherever fontconfig is live, so a page laid
    // out with it and painted without it wraps differently: on Linux the site's
    // pages painted up to 866 pixels taller than the layout they were read from.
    const launch = vi.spyOn(chromium, 'launch');
    const harness = await createHarness(OPTIONS);

    try {
      expect(launch.mock.calls[0]?.[0]?.args).toEqual(expect.arrayContaining([...CHROMIUM_RASTER_ARGS]));
    } finally {
      launch.mockRestore();
      await harness.close();
    }
  });
});

describe.skipIf(!BROWSER_AVAILABLE)('createHarness — what the page painted before', () => {
  it('paints the same content to the same bytes after an edit and its revert', async () => {
    // A harness mounts subject after subject on one page. With partial raster,
    // a remount repaints only the damaged part of each tile, and the repainted
    // pixels come out one colour level off a whole-tile paint, so the same
    // content painted after an edit differs from the same content painted
    // first.
    const harness = await createHarness(OPTIONS);
    const page = harness.page;

    try {
      await page.setContent(
        '<style>body{margin:8px;font:16px system-ui}div{border:1px solid #ddd;border-radius:6px;padding:12px}</style>' +
          '<div><b>Todos</b><ul><li><input type=checkbox checked> one</li><li><input type=checkbox> two</li></ul></div>',
      );
      const first = await page.screenshot();

      const swap = (to: string): Promise<void> =>
        page.evaluate((html) => {
          window.document.querySelector('li')!.firstElementChild!.outerHTML = html;
        }, to);
      await swap('<span style="display:inline-block;width:13px;height:13px;background:#36c"></span>');
      await page.screenshot();
      await swap('<input type=checkbox checked>');

      expect((await page.screenshot()).equals(first)).toBe(true);
    } finally {
      await harness.close();
    }
  });
});

describe.skipIf(!BROWSER_AVAILABLE)('createHarness — a declared timezone and locale', () => {
  it('opens the page in the timezone and language the run declares', async () => {
    const harness = await createHarness({ ...OPTIONS, timezoneId: 'Asia/Tokyo', locale: 'de-DE' });

    try {
      expect(await harness.page.evaluate(regionOf)).toEqual({ timeZone: 'Asia/Tokyo', language: 'de-DE' });
    } finally {
      await harness.close();
    }
  });
});

describe.skipIf(!BROWSER_AVAILABLE)('createHarness — a phone', () => {
  // With no viewport meta a phone lays the page out 980 wide, which only `isMobile` does.
  const screenOf = () => ({ coarse: matchMedia('(pointer: coarse)').matches, width: document.documentElement.clientWidth });
  const phone = { ...OPTIONS, viewport: { ...VIEWPORT, width: 412, height: 839 }, warm: true };

  it('opens the page as a touch phone when asked, beside a desktop page of the same size', async () => {
    const desktop = await createHarness(phone);
    const mobile = await createHarness({ ...phone, isMobile: true, hasTouch: true });

    try {
      expect(await desktop.page.evaluate(screenOf)).toEqual({ coarse: false, width: 412 });
      expect(await mobile.page.evaluate(screenOf)).toEqual({ coarse: true, width: 980 });
    } finally {
      await mobile.close();
      await desktop.close();
    }
  });
});

describe.skipIf(!BROWSER_AVAILABLE)('createHarness — a document the harness did not open', () => {
  /**
   * The agent has to be in the *next* document too.
   *
   * A session is one load and N subjects, and that is the whole economic
   * argument — but the page is not this harness's to control. A Storybook
   * preview reloads itself when a render it is replacing is still pending
   * (`StoryRender.teardown`), a subject can set `location`, a meta refresh can
   * fire. Installed with `addScriptTag` alone the agent goes with the document,
   * and every subject after that point is refused with `missing page agent
   * __variance_authority_page_agent__` — truthful, and useless, because the
   * capture path is gone rather than the capture.
   *
   * `page.reload()` here stands for all of those: it is the cheapest way to
   * produce the one condition they share, a document this harness did not open.
   */
  it('captures from a document that replaced the one it injected into', async () => {
    const harness = await createHarness(OPTIONS);

    try {
      const before = await harness.capture('alpha', 'base');
      expect(before.environment.conditions['renders']).toBe(1);

      await harness.page.reload({ waitUntil: 'load' });

      const after = await harness.capture('beta', 'base');

      // The counter lives in the agent's closure, so a 1 here is the assertion
      // twice over: the agent is present, and it is a *new* agent — the page
      // really did change documents rather than the reload being a no-op.
      expect(after.environment.conditions['renders']).toBe(1);
      expect(after.subject.id).toBe('fixture:beta');
    } finally {
      await harness.close();
    }
  });
});

/** Where a story recorded in this realm listens; mirrors `NOTE` in sense's `story-listen.cts`. */
const NOTE = Symbol.for('variance-authority.story.note');

const RELOADING = 'http://reloading.test/';
const RELOADING_PAGE = `<script>console.log('document loaded')</script>
<button id="choose" onclick="console.log('chose tea')">Choose</button>
<button id="restart" onclick="console.warn('server connection lost'); location.reload()">Restart</button>
<button id="overlap" onclick="location.reload(); location.hash = 'later'">Overlap</button>
<button id="fail" onclick="setTimeout(() => { throw new Error('checkout broke\\nat line 2'); })">Fail</button>
<iframe src="${RELOADING}frame"></iframe>`;

describe.skipIf(!BROWSER_AVAILABLE)('createHarness — a story recorded in this realm', () => {
  const realm = globalThis as { [NOTE]?: (text: string) => void };
  const reloading: HarnessOptions = {
    ...OPTIONS,
    url: RELOADING,
    prepare: (page) =>
      page.route(`${RELOADING}**`, (route) =>
        route.fulfill({ contentType: 'text/html', body: route.request().url().endsWith('/frame') ? '<p>a frame</p>' : RELOADING_PAGE }),
      ),
  };

  afterAll(() => {
    delete realm[NOTE];
  });

  it("is told what the page printed, where it went and what it threw, in the order Node heard it", async () => {
    const notes: string[] = [];
    realm[NOTE] = (text) => notes.push(text);
    const harness = await createHarness(reloading);
    try {
      await harness.page.click('#choose');
      await harness.page.click('#restart');
      await expect.poll(() => notes.filter((note) => note === 'page console.log document loaded').length).toBe(2);
      await harness.page.click('#fail');
      await expect.poll(() => notes.some((note) => note.startsWith('page error'))).toBe(true);
    } finally {
      await harness.close();
    }

    expect(notes).toEqual([
      `page navigated ${RELOADING}`,
      'page console.log document loaded',
      'page console.log chose tea',
      'page console.warn server connection lost',
      `page reloaded ${RELOADING}`,
      'page console.log document loaded',
      'page error Error: checkout broke',
    ]);
  });

  it('names a reload that a same-document move started under', async () => {
    const notes: string[] = [];
    realm[NOTE] = (text) => notes.push(text);
    const harness = await createHarness(reloading);
    try {
      await harness.page.click('#overlap');
      await expect.poll(() => notes.filter((note) => note === 'page console.log document loaded').length).toBe(2);
    } finally {
      await harness.close();
    }

    expect(notes.filter((note) => note.startsWith('page navigated') || note.startsWith('page reloaded'))).toEqual([
      `page navigated ${RELOADING}`,
      `page reloaded ${RELOADING}`,
    ]);
  });

  it('is told only the console lines a story prints anywhere else', async () => {
    const notes: string[] = [];
    realm[NOTE] = (text) => notes.push(text);
    const harness = await createHarness(reloading);
    try {
      await harness.page.evaluate(() => {
        console.table([1]);
        console.count();
        console.info('kept');
      });
      await expect.poll(() => notes.includes('page console.info kept')).toBe(true);
    } finally {
      await harness.close();
    }

    expect(notes.filter((note) => note.startsWith('page console.') && note !== 'page console.log document loaded')).toEqual([
      'page console.info kept',
    ]);
  });

  it('is told the page crashed', async () => {
    const notes: string[] = [];
    realm[NOTE] = (text) => notes.push(text);
    const harness = await createHarness(reloading);
    try {
      // A crash is the subject, and Chromium kills the renderer only for this address; the navigation is aborted.
      await harness.page.goto('chrome://crash').catch(() => undefined);
      await expect.poll(() => notes.includes('page crashed')).toBe(true);
    } finally {
      await harness.close();
    }
  });

  it('listens to nothing more when no story records', async () => {
    delete realm[NOTE];
    const harness = await createHarness(reloading);
    try {
      // The harness's own error listeners and Playwright's own crash one, and no story's beside them.
      expect(harness.page.listenerCount('console')).toBe(1);
      expect(harness.page.listenerCount('pageerror')).toBe(1);
      expect(harness.page.listenerCount('crash')).toBe(1);
    } finally {
      await harness.close();
    }
  });
});

describe.skipIf(!BROWSER_AVAILABLE)('createHarness — failures', () => {
  it('tells an address nothing listens at from a server that hangs up', async () => {
    const server = createServer((request) => request.socket.destroy());
    await new Promise<void>((settle) => server.listen(0, '127.0.0.1', settle));
    const { port } = server.address() as { port: number };
    const url = `http://127.0.0.1:${port}/`;
    const failure = () =>
      createHarness({ ...OPTIONS, url }).then(
        () => 'opened',
        (error: unknown) => error,
      );

    const hungUp = await failure();
    await new Promise<void>((settle) => server.close(() => settle()));
    const refused = await failure();

    expect(hungUp).toBeInstanceOf(Error);
    expect(unserved(url, 'the server', hungUp)).toBeUndefined();
    expect(unserved(url, 'the server', refused)?.message).toContain(`nothing is listening at http://127.0.0.1:${port}`);
  });

  it('says which global was missing rather than timing out', async () => {
    await expect(
      createHarness({ ...OPTIONS, bundle: '/* installs nothing */' }),
    ).rejects.toThrow(AGENT_GLOBAL);
  });

  it('surfaces a page-side throw instead of swallowing it', async () => {
    await expect(
      createHarness({ ...OPTIONS, bundle: 'throw new Error("bundle exploded");' }),
    ).rejects.toThrow(/bundle exploded/);
  });
});

// Announced at module scope, because that is the only place a reader of a
// skipped run sees anything. `it.skip` titles are invisible under the default
// reporter, which is the one CI uses.
if (!BROWSER_AVAILABLE) {
  console.warn(
    '\n@variance-authority/playwright (harness): skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}
