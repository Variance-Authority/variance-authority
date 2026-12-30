import { createServer, type Server } from 'node:http';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { routeCollector, type Collected, type Collector, type Plan } from './index.js';

/**
 * The `list` arm, driven against pages a real server served.
 *
 * This suite exists because of a sentence in `surface.md`: `subjects.kind:
 * "list"` parses, plans and is unit-tested with a fake collector, and **no real
 * suite had ever entered through it** — "the reverse of the usual failure and
 * still a failure". A unit test with a fake page would reproduce that failure
 * exactly, so the pages here are served over a socket and read by a browser.
 */

const BROWSER_AVAILABLE = ((): boolean => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

const PAGES: Readonly<Record<string, string>> = {
  '/ready': `<!doctype html><html><body><main id="app">
      <section data-testid="panel"><h1>Checkout</h1><p>Two items</p></section>
    </main></body></html>`,
  // Attaches its marker late, which is the whole reason `ready` is per route: a
  // page that fetches after load exists *before* its content does, and `load`
  // has already fired by then.
  '/deferred': `<!doctype html><html><body><main id="app">loading…</main>
      <script>setTimeout(() => {
        document.querySelector('#app').innerHTML =
          '<section data-testid="late"><h1>Arrived</h1></section>';
      }, 120)</script></body></html>`,
  // Marks itself out of the run. The marker sits outside the root on purpose:
  // the page decides for the whole page, not for the region a run photographs.
  '/prose': `<!doctype html><html><body>
      <article data-variance-exclude="a long markdown document"></article>
      <main id="app"><p>Prose</p></main></body></html>`,
  '/rootless': `<!doctype html><html><body><h1>Another layout</h1></body></html>`,
};

let server: Server | undefined;
let base = '';
let collector: Collector | undefined;

const PLAN: Plan = {
  subjects: [
    { subject: { id: 'page/ready', kind: 'route' } },
    { subject: { id: 'page/deferred', kind: 'route' } },
    { subject: { id: 'page/missing', kind: 'route' } },
    { subject: { id: 'page/prose', kind: 'route' } },
  ],
  notObserved: [],
  warnings: [],
};

beforeAll(async () => {
  if (!BROWSER_AVAILABLE) return;

  server = createServer((request, response) => {
    if (request.url === '/moved') {
      response.writeHead(302, { location: '/ready' }).end();
      return;
    }
    if (request.url === '/sent-home') {
      response
        .writeHead(404, { 'content-type': 'text/html; charset=utf-8' })
        .end("<!doctype html><body>not found<script>history.replaceState(null, '', '/ready')</script></body>");
      return;
    }
    if (request.url === '/renames') {
      response
        .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
        .end(
          '<!doctype html><body><main id="app">here</main>' +
            "<script>addEventListener('hashchange', () => history.replaceState(null, '', '/gone'))</script></body>",
        );
      return;
    }
    const body = PAGES[(request.url ?? '/').split('?')[0] ?? '/'];
    if (body === undefined) {
      response.writeHead(404).end('not found');
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(body);
  });

  const port = await new Promise<number>((resolve) => {
    server!.listen(0, '127.0.0.1', () => {
      const address = server!.address();
      resolve(address === null || typeof address === 'string' ? 0 : address.port);
    });
  });
  base = `http://127.0.0.1:${port}`;

  collector = await routeCollector({
    routes: {
      'page/ready': `${base}/ready`,
      'page/deferred': `${base}/deferred`,
      'page/prose': `${base}/prose`,
    },
    roots: ['#app'],
    ready: { 'page/deferred': '[data-testid="late"]' },
    readyTimeoutMs: 5000,
  })({
    config: {
      viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
    },
    plan: PLAN,
  });
}, 120_000);

afterAll(async () => {
  await collector?.close();
  server?.closeAllConnections();
  if (server !== undefined) await new Promise<void>((resolve) => server!.close(() => resolve()));
});

/** What a collector with these roots answers for each route, in order. A route is `page/<path>`. */
async function collectWithRoots(roots: readonly string[], ids: readonly string[]) {
  const own = await routeCollector({
    routes: Object.fromEntries(ids.map((id) => [id, `${base}/${id.slice('page/'.length)}`])),
    roots,
  })({
    config: {
      viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
    },
    plan: { subjects: ids.map((id) => ({ subject: { id, kind: 'route' } })), notObserved: [], warnings: [] },
  });

  try {
    const answers: PromiseSettledResult<Collected>[] = [];
    for (const planned of (await own.plan()).subjects) {
      answers.push(...(await Promise.allSettled([own.collect(planned)])));
    }
    return answers;
  } finally {
    await own.close();
  }
}

const chromium_ = BROWSER_AVAILABLE ? describe : describe.skip;

// Announced at module scope, because that is the only place a reader of a
// skipped run sees anything: vitest's default reporter never prints a skipped
// test's name, and CI runs the default reporter.
if (!BROWSER_AVAILABLE) {
  console.warn(
    '\npackages/route-collector: skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

chromium_('a run over routes', () => {
  it('returns the plan the run computed, each subject with the address declared for it', async () => {
    // The `list` arm's whole shape: the CLI plans from `subjects.ids` and the
    // collector says where each id lives. A collector that planned for itself
    // would make the config's ids decorative.
    const { subjects, ...rest } = await collector!.plan();
    expect({ ...rest, subjects: subjects.map(({ address: _, ...planned }) => planned) }).toEqual(PLAN);

    const paths = subjects.map(({ subject, address }) => [subject.id, address && new URL(address).pathname]);
    expect(Object.fromEntries(paths)).toEqual({
      'page/ready': '/ready',
      'page/deferred': '/deferred',
      'page/missing': undefined,
      'page/prose': '/prose',
    });
  });

  it('collects a served page as a document and a snapshot from one read', async () => {
    const collected = await collector!.collect(PLAN.subjects[0]!);

    expect(collected.ok).toBe(true);
    if (!collected.ok) return;

    // Both products, from one read of one mount. Two reads would be two states,
    // and any disagreement between the image and the names attached to it would
    // be a story about which of them was looking at what.
    expect(collected.document.subject).toEqual({ id: 'page/ready', kind: 'route' });
    expect(collected.document.html).toContain('Checkout');
    expect(collected.snapshot).toBeDefined();
  });

  it('bounds the subject to the declared root, so page chrome stays out', async () => {
    const collected = await collector!.collect(PLAN.subjects[0]!);

    expect(collected.ok).toBe(true);
    if (!collected.ok) return;

    // `#app`, not `body`. If the root were ignored the document would carry the
    // whole page, and every subject would move whenever anything outside it did.
    expect(collected.document.html).not.toContain('<body');
  });

  it('waits for a declared marker, and captures what arrived after load', async () => {
    // The reason `ready` is per route. `load` fires when the document is parsed,
    // which for this page is while it still says "loading…" — a run without the
    // marker photographs the placeholder and calls it the component.
    const collected = await collector!.collect(PLAN.subjects[1]!);

    expect(collected.ok).toBe(true);
    if (!collected.ok) return;
    expect(collected.document.html).toContain('Arrived');
    expect(collected.document.html).not.toContain('loading…');
  });

  it('says where the read spent its time, the page\'s own steps in place of the answer they ran inside', async () => {
    // Away first, so this read navigates: the page already showing is not loaded again.
    await collector!.collect(PLAN.subjects[0]!);
    const collected = await collector!.collect(PLAN.subjects[1]!);

    expect(collected.ok).toBe(true);
    if (!collected.ok) return;
    const steps = collected.steps ?? [];
    const names = steps.map((step) => step.step);
    const named = ['navigate', 'ready', 'agent', 'document', 'capture', 'transfer', 'parse', 'normalize'];

    // In run order: the driver's, then the page's, then what crossing back and
    // reading the answer cost. `read` itself is gone: the page's steps and
    // `transfer` are what it was made of.
    expect(names.filter((name) => named.includes(name))).toEqual(named);
    expect(names).not.toContain('read');
    expect(steps.every((step) => step.ms >= 0)).toBe(true);
  });

  it('keeps a route\'s readiness marker when widths split it into several subjects', async () => {
    // `widths` renames the subject and not the route, and the marker belongs to
    // what the route renders. Keyed by the widened id alone, adding one line of
    // config would drop every wait in the file — and a route that is never
    // waited for is captured mid-arrival rather than refused, so the loss is a
    // baseline of a placeholder.
    const widened = await routeCollector({
      routes: { 'page/deferred': `${base}/deferred` },
      roots: ['#app'],
      widths: [420],
      ready: { 'page/deferred': '[data-testid="late"]' },
      readyTimeoutMs: 5000,
    })({
      config: {
        viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
      },
      plan: {
        subjects: [{ subject: { id: 'page/deferred', kind: 'route' } }],
        notObserved: [],
        warnings: [],
      },
    });

    try {
      const plan = await widened.plan();
      expect(plan.subjects.map((planned) => planned.subject.id)).toEqual(['page/deferred@420']);

      const collected = await widened.collect(plan.subjects[0]!);
      expect(collected.ok).toBe(true);
      if (!collected.ok) return;
      expect(collected.document.html).toContain('Arrived');
      expect(collected.document.html).not.toContain('loading…');
    } finally {
      await widened.close();
    }
  });

  it('accepts a pattern where every page carries the same marker', async () => {
    // A framework that attaches one readiness marker to every page it renders
    // makes the per-subject map five hundred copies of one line, and a map like
    // that drifts: the page added last is the page nobody keyed, and a route
    // that is never waited for is captured mid-arrival rather than refused.
    const patterned = await routeCollector({
      routes: { 'page/deferred': `${base}/deferred` },
      roots: ['#app'],
      ready: { 'page/*': '[data-testid="late"]' },
      readyTimeoutMs: 5000,
    })({
      config: {
        viewport: { width: 800, height: 600, deviceScaleFactor: 1, colorScheme: 'light' },
      },
      plan: {
        subjects: [{ subject: { id: 'page/deferred', kind: 'route' } }],
        notObserved: [],
        warnings: [],
      },
    });

    try {
      const plan = await patterned.plan();
      const collected = await patterned.collect(plan.subjects[0]!);

      expect(collected.ok).toBe(true);
      if (!collected.ok) return;
      expect(collected.document.html).toContain('Arrived');
      expect(collected.document.html).not.toContain('loading…');
    } finally {
      await patterned.close();
    }
  });

  it('reports an id with no route rather than dropping it', async () => {
    // A run that observes two of three subjects and says nothing about the third
    // is the silence this project refuses. It travels as a value, not an
    // exception, so one missing route does not cost the others their captures.
    const collected = await collector!.collect(PLAN.subjects[2]!);

    expect(collected.ok).toBe(false);
    if (collected.ok) return;
    expect(collected.because).toContain('page/missing');
  });

  it('leaves out a page that marks itself excluded, naming its reason, and photographs nothing', async () => {
    // The page knows it is prose; a list in the config would have to be kept in
    // step with every page added. Excluded is a decision and not a failure, so
    // it travels as its own answer, with the reason the page gave.
    const collected = await collector!.collect(PLAN.subjects[3]!);

    expect(collected).toEqual({
      ok: false,
      excluded: true,
      because: 'the page excludes itself (`data-variance-exclude`): a long markdown document',
    });
  });

  it('refuses a page that holds none of the roots, naming them and the address, and observes the next route', async () => {
    const [bare, ready] = await collectWithRoots(['#app', 'main'], ['page/rootless', 'page/ready']);

    expect(bare).toEqual({
      status: 'fulfilled',
      value: {
        ok: false,
        because: `no element on the page at ${base}/rootless matches \`roots\`: \`#app\`, \`main\``,
      },
    });
    expect(ready).toMatchObject({ status: 'fulfilled', value: { ok: true } });
  });

  it('refuses a route the server answered with an error, naming the status and the address, and observes the others', async () => {
    const [ready, gone, moved] = await collectWithRoots(['body'], ['page/ready', 'page/gone', 'page/moved']);

    expect(ready).toMatchObject({ status: 'fulfilled', value: { ok: true } });
    expect(gone).toEqual({
      status: 'fulfilled',
      value: { ok: false, because: `the server answered ${base}/gone with status 404` },
    });
    // The server sends this one on to `/ready`, which answers 200.
    expect(moved).toMatchObject({ status: 'fulfilled', value: { ok: true } });
  });

  it('refuses the first declared route the same way, and a second address on the document it left', async () => {
    // The address after the `#` changes with no request, so the document it left must not stand in for it.
    const [first, section, ready] = await collectWithRoots(['body'], ['page/gone', 'page/gone#section', 'page/ready']);

    expect(first).toMatchObject({ value: { because: `the server answered ${base}/gone with status 404` } });
    expect(section).toMatchObject({ value: { because: `the server answered ${base}/gone#section with status 404` } });
    expect(ready).toMatchObject({ status: 'fulfilled', value: { ok: true } });
  });

  it('observes a route by its own answer when the page before it took over its address', async () => {
    const [sentHome, ready] = await collectWithRoots(['#app'], ['page/sent-home', 'page/ready']);

    expect(sentHome).toMatchObject({ value: { because: `the server answered ${base}/sent-home with status 404` } });
    expect(ready).toMatchObject({ status: 'fulfilled', value: { ok: true } });
  });

  it('observes a second address on a document that changes its address when the part after the `#` changes', async () => {
    const [, section] = await collectWithRoots(['#app'], ['page/renames', 'page/renames#section']);

    expect(section).toMatchObject({ status: 'fulfilled', value: { ok: true } });
  });

  it('still throws when the page fails for a reason that is not a missing root', async () => {
    const [invalid] = await collectWithRoots(['#['], ['page/ready']);

    expect(invalid).toMatchObject({
      status: 'rejected',
      reason: { message: expect.stringContaining('not a valid selector') },
    });
  });
});

it.todo(
  'a route captured as an in-place raster from the page this collector already drove reaches the same verdict as the document it emits today — ADR-0044 calls this cell coherent because the collector owns a painted browser, and nothing builds it: the collector needs an in-place material option and its own launch recipe carried as renderer identity',
);
