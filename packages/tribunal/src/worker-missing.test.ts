// Where a catalog picture is from, and why a subject has none, through the whole
// handler, the real sweep and the real SQL.

import { beforeEach, describe, expect, it } from 'vitest';
import type { CliRunReport, ObservationRecord } from '@variance-authority/report';
import type { D1Like } from './bindings.js';
import type { CatalogItem, CatalogPage } from './catalog.js';
import { CANDIDATE, IDENTITY, PREVIOUS, ingest, report } from './__fixtures__/review.js';
import { bearerPolicy, createMemoryR2, createSqliteD1 } from './testing.js';
import { createTribunal, type Tribunal } from './worker.js';

const INGEST = 'ingest-token-0123456789';
const REVIEW = 'review-token-0123456789';
const CARD = 'story:card--plain';
const AFTER = { bytes: CANDIDATE, documentDigest: 'deadbeef', width: 2, height: 2, missingFonts: [] };

let db: D1Like;
let worker: Tribunal;

const serve = (project: string): Tribunal =>
  createTribunal({
    db,
    bucket: createMemoryR2(),
    project,
    policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
    now: () => new Date('2026-06-10T00:00:00.000Z'),
  });

beforeEach(async () => {
  db = await createSqliteD1();
  worker = serve('shop');
});

async function call(path: string, token: string, body?: unknown): Promise<Response> {
  const answer = await worker.fetch(
    new Request(`https://variance.example.com${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  expect(answer.ok).toBe(true);
  return answer;
}

/** A run of the card on one day of June. It sends the picture only when `drawn`, with what that changes. */
async function push(
  day: number,
  {
    drawn = false,
    verdict = 'unchanged',
    retention = 'durable',
    signals,
  }: {
    drawn?: boolean | object;
    verdict?: ObservationRecord['verdict'];
    retention?: CliRunReport['retention'];
    signals?: ObservationRecord['signals'];
  } = {},
): Promise<void> {
  const observation: ObservationRecord = {
    subject: CARD,
    verdict,
    because: 'said',
    changedPixels: 0,
    regions: [],
    ...(signals === undefined ? {} : { signals }),
  };
  const at = `2026-06-0${day}T10:00:00.000Z`;
  await call(
    '/review/builds',
    INGEST,
    ingest({
      build: `ci-${day}`,
      report: report({ at, retention, observations: [observation], notObserved: [] }),
      images: (drawn === false ? {} : { [CARD]: { after: { ...AFTER, ...(drawn === true ? {} : drawn) } } }) as never,
    }),
  );
}

/** A baseline whose bytes are not the run's: an accept encodes the picture again. */
async function put(raster: object = {}): Promise<void> {
  await call('/baseline/put', INGEST, {
    key: { subject: CARD },
    raster: { documentDigest: 'cafe', identity: IDENTITY, missingFonts: [], width: 2, height: 2, bytes: PREVIOUS, ...raster },
  });
}

const approve = (day: number): Promise<Response> =>
  call(`/review/builds/ci-${day}/subjects/${encodeURIComponent(CARD)}/decision`, REVIEW, { decision: 'approved', by: 'marina' });

const sweep = (days: number): Promise<Response> => call(`/review/sweep?days=${days}`, REVIEW, {});

async function card(): Promise<CatalogItem> {
  const { items } = (await (await call('/review/catalog', REVIEW)).json()) as CatalogPage;
  expect(items).toHaveLength(1);
  return items[0]!;
}

describe('a catalog picture', () => {
  it('names the run it is from', async () => {
    await push(1, { drawn: true });
    await push(2);
    expect((await card()).picture).toMatchObject({ build: 'ci-1' });
    expect(await card()).not.toHaveProperty('missing');
  });

  it('that is a baseline names the last approved run, then another kept one with the same picture, then none', async () => {
    await push(1, { drawn: true });
    await push(2, { drawn: true });
    await push(3, { drawn: true });
    await approve(1);
    await approve(2);
    await push(5);
    const { picture } = await card();
    expect(picture).toMatchObject({ sameAs: 'ci-2' });
    expect(picture).not.toHaveProperty('build');

    await sweep(7);
    expect((await card()).picture).toEqual({ id: picture!.id, sameAs: 'ci-3' });
    await sweep(6);
    expect((await card()).picture).toEqual({ id: picture!.id });
  });

  it('that is a baseline names a run with its exact bytes before an older one of the same document', async () => {
    await push(1, { drawn: true });
    await push(2, { drawn: { bytes: PREVIOUS } });
    await put({ documentDigest: AFTER.documentDigest });
    await push(3);
    expect((await card()).picture).toMatchObject({ sameAs: 'ci-2' });
  });

  it('that is a baseline names its run in whichever order the run wrote its renderer', async () => {
    const identity = Object.fromEntries(Object.entries(IDENTITY).reverse());
    await push(1, { drawn: { identity } });
    await put({ documentDigest: AFTER.documentDigest });
    await push(2);
    expect((await card()).picture).toMatchObject({ sameAs: 'ci-1' });
  });

  it('that `variance accept` wrote as other bytes names the run that drew the document', async () => {
    await push(1, { drawn: true });
    await put({ documentDigest: 'cafe' });
    await push(2);
    expect((await card()).picture).not.toHaveProperty('sameAs');

    await put({ documentDigest: AFTER.documentDigest });
    expect((await card()).picture).toMatchObject({ sameAs: 'ci-1' });

    await put({ documentDigest: AFTER.documentDigest, identity: { ...IDENTITY, engine: 'firefox-140' } });
    await db.prepare(`DELETE FROM baselines WHERE identity NOT LIKE '%firefox-140%'`).run();
    expect((await card()).picture).not.toHaveProperty('sameAs');
  });
});

describe('a subject with no picture', () => {
  const why = async (): Promise<unknown> => {
    const { picture, missing } = await card();
    expect(picture).toBeUndefined();
    return missing;
  };

  it('says its baselines are not kept here when the run compared it with one that is not', async () => {
    await push(1);
    expect(await why()).toEqual({ because: 'elsewhere' });
  });

  it('says the run sent none when the subject changed, because a change is sent wherever baselines are', async () => {
    await push(1, { verdict: 'changed' });
    expect(await why()).toEqual({ because: 'not-sent' });
  });

  it('is not marked by the sweep of another project', async () => {
    await push(1, { verdict: 'new' });
    const here = worker;
    worker = serve('other');
    await push(1, { drawn: true });
    await sweep(0);
    worker = here;
    expect(await why()).toEqual({ because: 'not-sent' });
  });

  it('says the last build that had one expired, also where its baselines are not kept here', async () => {
    await push(1, { drawn: true });
    await push(2, { drawn: true });
    await push(3);
    await push(9);
    await sweep(3);
    expect(await why()).toEqual({ because: 'expired', build: 'ci-2' });
  });

  it('says the run sent none when there was no baseline to compare with', async () => {
    await push(1, { verdict: 'new' });
    expect(await why()).toEqual({ because: 'not-sent' });
  });

  it('says the run sent none when both pictures were the run\'s own', async () => {
    await push(1, { retention: 'ephemeral' });
    expect(await why()).toEqual({ because: 'not-sent' });
  });

  it('says the run sent none when the subject has no pixels, wherever its baseline is', async () => {
    await push(1, { signals: { document: 'unchanged', pixels: 'unobservable' } });
    expect(await why()).toEqual({ because: 'not-sent' });
  });

  it('says unknown when builds may have been removed before the deployment kept a record of it', async () => {
    await push(1, { verdict: 'new' });
    // As the migration leaves a subject that was stored before it.
    await db.prepare('UPDATE subjects SET expired_build = NULL').run();
    expect(await why()).toEqual({ because: 'unknown' });

    await push(9, { verdict: 'new' });
    expect(await why()).toEqual({ because: 'unknown' });
  });
});
