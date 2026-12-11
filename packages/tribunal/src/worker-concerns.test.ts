// The concern routes, through the whole handler: authentication, capability,
// validation and the store. The store's own rules are in
// [`concerns.test.ts`](./concerns.test.ts).

import { beforeEach, describe, expect, it } from 'vitest';
import { TRIBUNAL_API, createTribunal, type Tribunal } from './worker.js';
import type { Concern } from './concern-types.js';
import { ingest } from './__fixtures__/review.js';
import { bearerPolicy, createMemoryR2, createSqliteD1 } from './testing.js';
import { createReviewClient } from './ui/client.js';

const INGEST = 'ingest-token-0123456789';
const REVIEW = 'review-token-0123456789';
const SUBJECT = 'story:todos--populated';

let worker: Tribunal;

beforeEach(async () => {
  worker = createTribunal({
    db: await createSqliteD1(),
    bucket: createMemoryR2(),
    project: 'todomvc',
    policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
  });
  expect((await call('/review/builds', { token: INGEST, body: ingest() })).status).toBe(201);
});

function call(path: string, init: { token?: string; method?: string; body?: unknown } = {}): Promise<Response> {
  return worker.fetch(
    new Request(`https://variance.example.com${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers: {
        'content-type': 'application/json',
        ...(init.token === undefined ? {} : { authorization: `Bearer ${init.token}` }),
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    }),
  );
}

const RAISE = { build: 'ci-1001', subject: SUBJECT, title: 'Total moved', by: 'marina' };

describe('the concern routes', () => {
  it('raises, moves and lists a concern for the review token', async () => {
    const raised = await call('/review/concerns/raise', {
      token: REVIEW,
      body: { ...RAISE, region: { x: 0, y: 0, width: 1, height: 1 }, evidence: ['CartSummary.tsx:84'] },
    });
    expect(raised.status).toBe(201);
    const { concern } = (await raised.json()) as { concern: { id: number; state: string } };
    expect(concern.state).toBe('open');

    const moved = await call(`/review/concerns/${concern.id}`, {
      token: REVIEW,
      body: { state: 'resolved', by: 'marina', note: 'Intended' },
    });
    expect(moved.status).toBe(200);

    const listed = await call(`/review/concerns?build=ci-1001`, { token: REVIEW });
    const body = (await listed.json()) as { concerns: { state: string }[]; tally: unknown };
    expect(body.concerns.map((c) => c.state)).toEqual(['resolved']);
    expect(body.tally).toEqual({ open: 0, investigating: 0, resolved: 1, noted: 0 });
  });

  it('keeps concerns from the ingest token, read or written', async () => {
    // A concern is what a person wrote on the review surface, and reading that
    // surface is the review token's: the ingest token lives in CI, where anything
    // that dumps its environment prints it.
    await call('/review/concerns/raise', { token: REVIEW, body: RAISE });

    const read = await call(`/review/concerns?subject=${encodeURIComponent(SUBJECT)}&state=open`, { token: REVIEW });
    expect(((await read.json()) as { concerns: unknown[] }).concerns).toHaveLength(1);

    expect((await call(`/review/concerns?subject=${encodeURIComponent(SUBJECT)}`, { token: INGEST })).status).toBe(403);
    expect((await call('/review/concerns/raise', { token: INGEST, body: RAISE })).status).toBe(403);
    expect((await call('/review/concerns/1', { token: INGEST, body: { state: 'resolved', by: 'ci' } })).status).toBe(403);
  });

  it('keeps the component a region was raised on', async () => {
    const region = { x: 0, y: 0, width: 1, height: 1, component: 'CartSummary' };
    const raised = await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, region } });
    expect(raised.status).toBe(201);
    expect(((await raised.json()) as { concern: { region: unknown } }).concern.region).toEqual(region);
  });

  it('reads a null region as the whole render', async () => {
    const raised = await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, region: null } });
    expect(raised.status).toBe(201);
    expect(((await raised.json()) as { concern: Record<string, unknown> }).concern).not.toHaveProperty('region');
  });

  it('raises a note on a side of a build or on a baseline, and refuses a body that names neither', async () => {
    const raise = (body: object): Promise<Response> =>
      call('/review/concerns/raise', { token: REVIEW, body: { subject: SUBJECT, title: 'Nice', by: 'marina', ...body } });
    const decided = await call(`/review/builds/ci-1001/subjects/${encodeURIComponent(SUBJECT)}/decision`, {
      token: REVIEW,
      body: { decision: 'approved', by: 'marina' },
    });
    expect(decided.status).toBe(200);

    const before = await raise({ build: 'ci-1001', side: 'before', state: 'noted' });
    expect(((await before.json()) as { concern: Concern }).concern).toMatchObject({ state: 'noted', picture: { side: 'before' } });
    // An approval makes the after picture the baseline.
    const after = (await (await raise({ build: 'ci-1001' })).json()) as { concern: Concern };
    const baseline = await raise({ picture: after.concern.picture!.id });
    expect(baseline.status).toBe(201);
    expect(((await baseline.json()) as { concern: Concern }).concern.picture?.side).toBe('baseline');

    for (const body of [{}, { build: 'ci-1001', side: 'diff' }, { picture: 'x', side: 'after' }]) {
      expect((await raise(body)).status).toBe(400);
    }
    expect((await raise({ build: 'ci-1001', picture: after.concern.picture!.id })).status).toBe(201);
    expect((await raise({ build: 'ci-1001', picture: 'x' })).status).toBe(422);
    expect((await raise({ picture: 'x' })).status).toBe(422);
  });

  it('serves the picture a note names, the before side too', async () => {
    const raised = await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, side: 'before' } });
    const { concern } = (await raised.json()) as { concern: Concern };
    const at = new URLSearchParams({ subject: SUBJECT, picture: concern.picture!.id });

    expect((await call(`/review/catalog/picture?${at}`, { token: REVIEW })).status).toBe(200);
  });

  it('searches and pages what it lists, and refuses a page it cannot answer', async () => {
    for (const title of ['Banner one', 'Icons', 'Banner two']) {
      await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, title } });
    }
    const read = async (query: string): Promise<{ concerns: Concern[]; next?: number }> =>
      (await call(`/review/concerns?${query}`, { token: REVIEW })).json() as never;

    const newest = await read('query=banner&limit=1');
    expect(newest.concerns.map((concern) => concern.title)).toEqual(['Banner two']);
    const older = await read(`query=banner&limit=1&before=${newest.next}`);
    expect(older.concerns.map((concern) => concern.title)).toEqual(['Banner one']);
    expect(older).not.toHaveProperty('next');

    for (const query of ['limit=0', 'limit=x', 'before=x']) {
      expect((await call(`/review/concerns?${query}`, { token: REVIEW })).status).toBe(400);
    }
  });

  it('answers a stranger as it answers every other path', async () => {
    expect((await call('/review/concerns')).status).toBe(401);
  });

  it('refuses a body it cannot read as a concern', async () => {
    expect((await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, title: '' } })).status).toBe(400);
    expect((await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, title: '   ' } })).status).toBe(400);
    expect((await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, region: { x: 0 } } })).status).toBe(400);
    expect((await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, region: 'all' } })).status).toBe(400);
    const unnamed = { x: 0, y: 0, width: 1, height: 1, component: 7 };
    expect((await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, region: unnamed } })).status).toBe(400);
    expect((await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, evidence: 'x' } })).status).toBe(400);
    expect((await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, state: 'closed' } })).status).toBe(400);
    expect((await call('/review/concerns/abc', { token: REVIEW, body: { state: 'open', by: 'm' } })).status).toBe(404);
  });

  it('answers a concern about a subject the build never showed as the caller’s problem', async () => {
    const response = await call('/review/concerns/raise', { token: REVIEW, body: { ...RAISE, subject: 'story:nope' } });
    expect(response.status).toBe(422);
  });

  it('refuses a filter it does not know rather than answering everything', async () => {
    expect((await call('/review/concerns?state=closed', { token: REVIEW })).status).toBe(400);
  });

  it('says on /version that this deployment keeps concerns', async () => {
    expect(TRIBUNAL_API).toBeGreaterThanOrEqual(4);
    const version = (await (await call('/version', { token: REVIEW })).json()) as { api: number; schema: number };
    expect(version.api).toBe(TRIBUNAL_API);
    // The step that added the concern tables, not the latest: a later step that
    // keeps concerns too is not this test's business.
    expect(version.schema).toBeGreaterThanOrEqual(19);
  });

  it('answers the review page’s own client, raise to move to list', async () => {
    // The page and the routes agree on paths, methods and bodies only if one
    // drives the other: each pinned against its own fake would agree with nothing.
    const client = createReviewClient({
      endpoint: 'https://variance.example.com',
      token: REVIEW,
      fetch: (url, init) => worker.fetch(new Request(url, init)),
    });

    const raised = await client.raise({ ...RAISE, region: { x: 1, y: 2, width: 3, height: 4 }, evidence: ['baseline'] });
    const moved = await client.moveConcern(raised.id, { state: 'investigating', by: 'marina', note: 'Looking' });
    const listed = await client.concerns({ seenIn: 'ci-1001', state: 'investigating' });

    expect(moved.events.map((event) => event.state)).toEqual(['open', 'investigating']);
    expect(listed.concerns.map((concern) => concern.id)).toEqual([raised.id]);
    expect(listed.tally).toEqual({ open: 0, investigating: 1, resolved: 0, noted: 0 });
  });
});

describe('where a concern is raised', () => {
  // Access tells paths apart and not methods, so a machine's read and a reviewer's
  // write cannot share one: the read sits outside Access and the write behind it.
  it('is not the path the read sits on', async () => {
    const raising = await call('/review/concerns', { token: REVIEW, body: RAISE });

    expect(raising.status).toBe(405);
    expect(raising.headers.get('allow')).toBe('GET');
    expect(await raising.text()).toContain('/review/concerns/raise');
  });

  it('is refused anything but a POST', async () => {
    expect((await call('/review/concerns/raise', { token: REVIEW })).status).toBe(405);
  });
});
