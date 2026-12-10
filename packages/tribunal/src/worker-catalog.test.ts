// The catalog read, through the whole handler and the real SQL: what a pushed
// build and a written baseline each put in it, and what one page of it costs.

import { beforeEach, describe, expect, it } from 'vitest';
import type { ObservationRecord, SubjectOrigin } from '@variance-authority/report';
import type { D1Like } from './bindings.js';
import type { CatalogPage } from './catalog.js';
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

  it('finds a subject by its id, title, name, address, file and component', async () => {
    await push([seen('story:one', CARD), seen('route-two', CART), seen('three')], {
      composition: {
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

  it('keeps what a run stated when an acceptance or an older build says less', async () => {
    await push([seen('story:one', CARD)]);
    await put({ subject: 'story:one', title: 'Shop/Card', name: 'On sale', file: 'src/Card.stories.tsx' });
    await push([seen('story:one')], { build: 'ci-2', at: '2026-06-01T11:00:00.000Z' });
    await push([seen('story:one', { ...CARD, title: 'Old/Card' })], { build: 'ci-0', at: '2026-05-01T10:00:00.000Z' });
    expect((await catalog()).items).toMatchObject([{ origin: CARD, path: ['Shop', 'Card'] }]);

    // And a run pushed after its own acceptance still says what kind it is.
    await put({ subject: 'story:two', title: 'Shop/Two', name: 'Plain', file: 'src/Two.stories.tsx' });
    await push([seen('story:two', { kind: 'story', title: 'Shop/Two', name: 'Plain' })], { build: 'ci-3' });
    expect((await catalog({ query: 'story:two' })).items).toMatchObject([{ section: 'story', path: ['Shop', 'Two'] }]);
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
