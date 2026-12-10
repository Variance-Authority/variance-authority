// The catalog read, through the whole handler and the real SQL: what a pushed
// build and a written baseline each put in it, and what one page of it costs.

import { beforeEach, describe, expect, it } from 'vitest';
import type { ObservationRecord, SubjectOrigin } from '@variance-authority/report';
import type { D1Like } from './bindings.js';
import { createCatalog, type CatalogPage } from './catalog.js';
import { CANDIDATE, IDENTITY, PREVIOUS, ingest, report } from './__fixtures__/review.js';
import { bearerPolicy, createMemoryR2, createSqliteD1 } from './testing.js';
import { createTribunal, type Tribunal } from './worker.js';

const INGEST = 'ingest-token-0123456789';
const REVIEW = 'review-token-0123456789';

const CARD: SubjectOrigin = { kind: 'story', title: 'Shop/Card', name: 'On sale', file: 'src/Card.stories.tsx' };
const CART: SubjectOrigin = { kind: 'route', address: 'https://shop.example/checkout/cart' };

let worker: Tribunal;
/** Round trips and statements since the last reset. */
let spent = { trips: 0, statements: 0 };

beforeEach(async () => {
  worker = createTribunal({
    db: metered(await createSqliteD1()),
    bucket: createMemoryR2(),
    project: 'shop',
    policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
    now: () => new Date('2026-06-02T00:00:00.000Z'),
  });
});

function metered(db: D1Like): D1Like {
  return {
    prepare: (sql) => {
      spent.statements += 1;
      return db.prepare(sql);
    },
    batch: (statements) => {
      spent.trips += 1;
      return db.batch(statements);
    },
  };
}

function call(path: string, token: string, body?: unknown): Promise<Response> {
  return worker.fetch(
    new Request(`https://variance.example.com${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function catalog(query: Record<string, string> = {}): Promise<CatalogPage> {
  const answer = await call(`/review/catalog?${new URLSearchParams(query)}`, REVIEW);
  expect(answer.status).toBe(200);
  return (await answer.json()) as CatalogPage;
}

const found = async (query: string): Promise<string[]> =>
  (await catalog({ query })).items.map((item) => item.subject);

const seen = (subject: string, origin?: SubjectOrigin): ObservationRecord => ({
  subject,
  verdict: 'unchanged',
  because: 'same document',
  changedPixels: 0,
  regions: [],
  ...(origin === undefined ? {} : { origin }),
});

async function push(
  observations: readonly ObservationRecord[],
  { build = 'ci-1', at = '2026-06-01T10:00:00.000Z', ...rest }: Record<string, unknown> & { build?: string; at?: string } = {},
): Promise<void> {
  const { images, ...run } = rest;
  const body = ingest({ build, report: report({ at, observations, notObserved: [], ...run }), images: (images ?? {}) as never });
  expect((await call('/review/builds', INGEST, body)).status).toBe(201);
}

async function put(key: Record<string, string>, bytes = PREVIOUS): Promise<void> {
  const raster = { documentDigest: 'cafe', identity: IDENTITY, width: 2, height: 2, missingFonts: [], bytes };
  expect((await call('/baseline/put', INGEST, { key, raster })).status).toBe(200);
}

describe('the catalog', () => {
  it('lists a pushed build and a written baseline, each subject once, with the origin it was sent with', async () => {
    await push([seen('story:shop-card--on-sale', CARD), seen('/checkout/cart', CART), seen('bare')]);
    await push([seen('story:shop-card--on-sale', CARD)], { build: 'ci-2', at: '2026-06-01T11:00:00.000Z' });
    const test = { file: 'test/cart/total.test.ts', title: 'total', name: 'adds tax' };
    await put({ subject: 'test:total', ...test });
    await put({ subject: 'test:total', label: 'dark', ...test });

    const { items, buildsSince } = await catalog();
    expect(items.map(({ subject, origin, section, path }) => ({ subject, origin, section, path }))).toEqual([
      { subject: 'story:shop-card--on-sale', origin: CARD, section: 'story', path: ['Shop', 'Card'] },
      { subject: '/checkout/cart', origin: CART, section: 'route', path: ['checkout', 'cart'] },
      { subject: 'test:total', origin: test, section: 'file', path: ['test', 'cart', 'total.test.ts', 'total'] },
      { subject: 'bare', origin: undefined, section: 'none', path: [] },
    ]);
    expect(items[0]?.latest).toMatchObject({ build: 'ci-2', branch: 'feat/toolbar', verdict: 'unchanged' });
    expect(items[2]?.latest).toBeUndefined();
    expect(buildsSince).toBe('2026-06-01T10:00:00.000Z');
  });

  it('counts what was written about each subject, in whatever state', async () => {
    await push([seen('one'), seen('two')]);
    await put({ subject: 'one' });
    const [{ picture }] = (await catalog({ query: 'one' })).items as [CatalogPage['items'][number]];
    for (const state of ['noted', 'open']) {
      const raised = await call('/review/concerns/raise', REVIEW, { picture: picture!.id, subject: 'one', title: 'A', by: 'marina', state });
      expect(raised.status).toBe(201);
    }
    expect((await catalog()).items.map(({ subject, notes }) => [subject, notes])).toEqual([['one', 2], ['two', 0]]);
  });

  it('finds a subject by its id, title, name, address, file and component', async () => {
    await push([seen('story:one', CARD), seen('route-two', CART), seen('three')], {
      composition: {
        subjects: ['story:one', 'route-two', 'three'],
        components: [
          { component: 'PriceTag', subjects: ['story:one'], instances: 1, examples: [], within: [], createdBy: [], renders: [] },
        ],
      },
    });

    expect(await found('three')).toEqual(['three']);
    expect(await found('shop/card')).toEqual(['story:one']);
    expect(await found('on sale')).toEqual(['story:one']);
    expect(await found('checkout')).toEqual(['route-two']);
    expect(await found('card.stories')).toEqual(['story:one']);
    expect(await found('pricetag')).toEqual(['story:one']);
    expect(await found('card PriceTag')).toEqual(['story:one']);
    expect(await found('card checkout')).toEqual([]);
    // A field's name is not something anybody stated.
    expect(await found('address')).toEqual([]);
    expect(await found('%')).toEqual([]);
  });

  it('keeps the components it knows when a later build did not read that subject', async () => {
    const drawn = (component: string, subject: string) => ({
      composition: {
        subjects: [subject],
        components: [{ component, subjects: [subject], instances: 1, examples: [], within: [], createdBy: [], renders: [] }],
      },
    });
    await push([seen('one')], drawn('PriceTag', 'one'));
    await push([seen('one'), seen('two')], { build: 'ci-2', at: '2026-06-01T11:00:00.000Z', ...drawn('Badge', 'two') });
    expect(await found('PriceTag')).toEqual(['one']);

    // Read, and drawing none of them, is a different answer.
    await push([seen('one')], { build: 'ci-3', at: '2026-06-01T12:00:00.000Z', composition: { subjects: ['one'], components: [] } });
    expect(await found('PriceTag')).toEqual([]);
  });

  it('keeps every field of the origin a report states', async () => {
    const origin: SubjectOrigin = { kind: 'route', address: 'https://shop.example/x', title: 'Checkout', file: 'app/x.tsx' };
    await push([seen('x', origin)]);
    expect((await catalog()).items).toMatchObject([{ origin, section: 'route', path: ['x'] }]);
  });

  it('keeps no credentials or query of an address, whoever sent the build', async () => {
    await push([seen('x', { kind: 'route', address: 'https://u:p@shop.example/x?token=1' })]);
    expect((await catalog()).items).toMatchObject([{ origin: { address: 'https://shop.example/x' } }]);
  });

  it('lists an origin that names no title, address or file under none', async () => {
    const blank: SubjectOrigin[] = [{}, { name: 'n' }, { kind: 'story' }, { kind: 'story', title: '', file: '' }, { address: 'about:blank' }];
    await push(blank.map((origin, index) => seen(`s${index}`, origin)));
    expect((await catalog()).items.map((item) => item.section)).toEqual(blank.map(() => 'none'));
  });

  it('nests a title as Storybook does, whatever the spaces around its slashes', async () => {
    await push([seen('a', { kind: 'story', title: ' Shop / Card ' }), seen('b', { kind: 'story', title: 'Shop/Card' })]);
    expect((await catalog()).items.map((item) => item.path)).toEqual([['Shop', 'Card'], ['Shop', 'Card']]);
  });

  it('refuses a build whose origin it cannot place, and names the subject', async () => {
    for (const origin of [{ address: 'http://[bad' }, { title: null }, { kind: 'page' }, 'Shop/Card']) {
      const answer = await call('/review/builds', INGEST, ingest({ report: report({ observations: [seen('one', origin as never)] }) }));
      expect(answer.status).toBe(400);
      expect(await answer.text()).toContain('one');
    }
    expect((await catalog()).items).toEqual([]);
  });

  it('files a baseline accepted before any push where its run said it comes from', async () => {
    await put({ subject: 'story:one', ...CARD });
    await put({ subject: '/', name: 'index', kind: 'route', address: 'https://shop.example/' });
    expect((await catalog()).items).toMatchObject([
      { subject: 'story:one', section: 'story', path: ['Shop', 'Card'] },
      { subject: '/', section: 'route', path: [] },
    ]);
  });

  it('keeps what was last stated when an approval or an older build says less', async () => {
    await push([seen('story:one', CARD)]);
    await put({ subject: 'story:one' });
    await push([seen('story:one')], { build: 'ci-2', at: '2026-06-01T11:00:00.000Z' });
    await push([seen('story:one', { ...CARD, title: 'Old/Card' })], { build: 'ci-0', at: '2026-05-01T10:00:00.000Z' });
    expect((await catalog()).items).toMatchObject([{ origin: CARD, path: ['Shop', 'Card'] }]);
  });

  it('shows the latest build\'s picture, then the baseline, then the newest one an earlier build kept, and says which', async () => {
    const after = { bytes: CANDIDATE, documentDigest: 'deadbeef', width: 2, height: 2, missingFonts: [] };
    await push([seen('settled'), seen('earlier')], { images: { settled: { after }, earlier: { after } } });
    await push([seen('drawn'), seen('settled'), seen('earlier'), seen('unseen')], {
      build: 'ci-2',
      at: '2026-06-01T11:00:00.000Z',
      images: { drawn: { after } },
    });
    await put({ subject: 'drawn' });
    await put({ subject: 'settled' });

    const { items } = await catalog();
    const bytes = async (subject: string): Promise<string | undefined> => {
      const picture = items.find((item) => item.subject === subject)?.picture;
      if (picture === undefined) return undefined;
      const answer = await call(`/review/catalog/picture?${new URLSearchParams({ subject, picture: picture.id })}`, REVIEW);
      expect(answer.headers.get('content-type')).toBe('image/png');
      return Buffer.from(await answer.arrayBuffer()).toString('base64');
    };
    expect(await bytes('drawn')).toBe(CANDIDATE);
    expect(await bytes('settled')).toBe(PREVIOUS);
    expect(await bytes('earlier')).toBe(CANDIDATE);
    expect(await bytes('unseen')).toBeUndefined();
    const from = items.map(({ subject, picture }) => [subject, picture?.build]);
    expect(Object.fromEntries(from)).toEqual({ drawn: 'ci-2', settled: undefined, earlier: 'ci-1', unseen: undefined });

    // A picture is read as one subject's: the bucket is not browsable by key.
    const picture = items.find((item) => item.subject === 'drawn')?.picture?.id ?? '';
    const other = await call(`/review/catalog/picture?${new URLSearchParams({ subject: 'unseen', picture })}`, REVIEW);
    expect(other.status).toBe(404);
  });

  it('pages in tree order without a gap or a repeat, at the same cost however many subjects there are', async () => {
    const cost = async (): Promise<typeof spent> => {
      spent = { trips: 0, statements: 0 };
      await catalog({ limit: '2' });
      return { ...spent };
    };
    const story = (n: number): ObservationRecord =>
      seen(`story:${n}`, { kind: 'story', title: n % 2 === 0 ? 'A/B' : 'A b', name: String(n) });
    await push([story(1), story(2), story(3)]);
    expect(await cost()).toEqual({ trips: 1, statements: 2 });
    await push(Array.from({ length: 60 }, (_, n) => story(n)), { build: 'ci-2' });
    expect(await cost()).toEqual({ trips: 1, statements: 2 });

    const walked: string[] = [];
    let after: string | undefined;
    do {
      const page = await catalog({ limit: '7', ...(after === undefined ? {} : { after }) });
      walked.push(...page.items.map((item) => item.path.join('/')));
      after = page.next;
    } while (after !== undefined);
    expect(walked).toEqual([...Array<string>(30).fill('A/B'), ...Array<string>(30).fill('A b')]);
  });

  it('finds the latest build and the latest picture by one seek, however many builds are kept', async () => {
    await push([seen('one')]);
    let page = '';
    const db = await createSqliteD1();
    const reading = createCatalog({
      db: { ...db, prepare: (sql) => ((page = sql.includes('WITH page') ? sql : page), db.prepare(sql)) },
      bucket: createMemoryR2(),
      project: 'shop',
    });
    await reading.page({});

    const plan = await db.prepare(`EXPLAIN QUERY PLAN ${page}`).bind('shop', '', '', '[]', 1).all<{ id: number; parent: number; detail: string }>();
    const seeks = plan.results.filter((step) => /^SEARCH s USING .*at_ms|^SEARCH s USING COVERING INDEX build_subjects_(by_subject|drawn)/.test(step.detail));
    expect(seeks.length).toBeGreaterThanOrEqual(2);
    for (const { parent } of seeks) {
      expect(plan.results.filter((step) => step.parent === parent).map((step) => step.detail)).toHaveLength(1);
    }
    // Nor is every build that drew a baseline sorted to name one of them.
    const naming = plan.results.filter((step) => step.detail.startsWith('SEARCH e ')).map((step) => step.parent);
    expect(naming).toHaveLength(3);
    const sorted = plan.results.filter((step) => step.detail === 'USE TEMP B-TREE FOR ORDER BY');
    expect(sorted.filter((step) => naming.includes(step.parent))).toEqual([]);
  });

  it('forgets a subject once the sweep took its last build and no baseline holds it', async () => {
    await push([seen('kept'), seen('gone')]);
    await put({ subject: 'kept' });
    expect((await call('/review/sweep?days=0', REVIEW, {})).status).toBe(200);

    const { items, buildsSince } = await catalog();
    expect(items.map((item) => item.subject)).toEqual(['kept']);
    expect(buildsSince).toBeUndefined();
  });

  it('is read by a reviewer, and refuses a page it cannot answer', async () => {
    expect((await call('/review/catalog', INGEST)).status).toBe(403);
    expect((await call('/review/catalog/picture?subject=a&picture=b', INGEST)).status).toBe(403);
    expect((await call('/review/catalog', REVIEW, {})).status).toBe(405);
    expect((await call('/review/catalog?limit=100000', REVIEW)).status).toBe(400);
    expect((await call('/review/catalog?after=nonsense', REVIEW)).status).toBe(400);
    expect((await call('/baseline/put', INGEST, { key: { subject: 'a', file: 3 }, raster: {} })).status).toBe(400);
  });
});
