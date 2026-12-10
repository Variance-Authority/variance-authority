// What a subject can be compared with, through the whole handler and the real
// SQL: its baselines, the pictures of each kept build, and its variants.

import { beforeEach, describe, expect, it } from 'vitest';
import type { ObservationRecord, VariationRecord } from '@variance-authority/report';
import type { CatalogVersions } from './catalog-versions.js';
import { CANDIDATE, IDENTITY, PREVIOUS, ingest, report } from './__fixtures__/review.js';
import { bearerPolicy, createMemoryR2, createSqliteD1 } from './testing.js';
import { createTribunal, type Tribunal } from './worker.js';

const INGEST = 'ingest-token-0123456789';
const REVIEW = 'review-token-0123456789';
const CARD = 'story:card--plain';
const FIREFOX = { ...IDENTITY, engine: 'firefox-140' };

let worker: Tribunal;

beforeEach(async () => {
  worker = createTribunal({
    db: await createSqliteD1(),
    bucket: createMemoryR2(),
    project: 'shop',
    policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
    now: () => new Date('2026-06-02T00:00:00.000Z'),
  });
});

function call(path: string, token: string, body?: unknown): Promise<Response> {
  return worker.fetch(
    new Request(`https://variance.example.com${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}

async function versions(subject: string, query: Record<string, string> = {}): Promise<CatalogVersions> {
  const answer = await call(`/review/catalog/versions?${new URLSearchParams({ subject, ...query })}`, REVIEW);
  expect(answer.status).toBe(200);
  return (await answer.json()) as CatalogVersions;
}

const after = { bytes: CANDIDATE, documentDigest: 'deadbeef', width: 2, height: 2, missingFonts: [] };
const before = { bytes: PREVIOUS };

/** A build that drew each subject, with the images given or an after alone. */
async function push(
  build: string,
  images: Record<string, object>,
  { hour = 10, variations, ...run }: { hour?: number; variations?: readonly VariationRecord[]; commit?: string; branch?: string } = {},
): Promise<void> {
  const observations = Object.keys(images).map(
    (subject): ObservationRecord => ({ subject, verdict: 'changed', because: 'moved', changedPixels: 1, regions: [] }),
  );
  const at = `2026-06-01T${hour}:00:00.000Z`;
  const body = ingest({
    build,
    ...run,
    report: report({ at, observations, notObserved: [], ...(variations === undefined ? {} : { variations }) }),
    images: images as never,
  });
  expect((await call('/review/builds', INGEST, body)).status).toBe(201);
}

async function put(key: Record<string, string>, identity = IDENTITY, bytes = PREVIOUS): Promise<void> {
  const raster = { documentDigest: 'cafe', identity, width: 2, height: 2, missingFonts: [], bytes };
  expect((await call('/baseline/put', INGEST, { key, raster })).status).toBe(200);
}

const told = ({ pictures }: CatalogVersions): unknown[] =>
  pictures.map(({ side, build, commit, branch, renderer }) => [side, build, commit, branch, renderer.engine]);

describe('the versions of a subject', () => {
  it('are its baselines and both pictures of each kept build, with their commit, branch and renderer', async () => {
    await push('ci-1', { [CARD]: { after } }, { commit: 'aaa', branch: 'main' });
    await push('ci-2', { [CARD]: { before, after } }, { hour: 11, commit: 'bbb', branch: 'feat/card' });
    await put({ subject: CARD }, IDENTITY, CANDIDATE);
    await put({ subject: CARD, label: 'dark' }, FIREFOX);

    const read = await versions(CARD);
    expect(told(read)).toEqual([
      // The oldest kept build that drew the accepted picture is where it is from.
      ['baseline', 'ci-1', 'aaa', 'main', IDENTITY.engine],
      ['baseline', undefined, undefined, undefined, 'firefox-140'],
      ['after', 'ci-2', 'bbb', 'feat/card', IDENTITY.engine],
      ['before', 'ci-2', 'bbb', 'feat/card', IDENTITY.engine],
      ['after', 'ci-1', 'aaa', 'main', IDENTITY.engine],
    ]);
    expect(read.pictures[1]).toMatchObject({ label: 'dark', size: { width: 2, height: 2 } });
    expect(new Set(read.pictures.map(({ from }) => from)).size).toBe(5);
    expect(read.pictures[3]?.from).toBe('before:ci-2');

    for (const { id, side } of read.pictures.slice(2, 4)) {
      const answer = await call(`/review/catalog/picture?${new URLSearchParams({ subject: CARD, picture: id })}`, REVIEW);
      expect(Buffer.from(await answer.arrayBuffer()).toString('base64')).toBe(side === 'after' ? CANDIDATE : PREVIOUS);
    }
  });

  it('are the two sides of the one build, where no history is kept', async () => {
    await push('ci-1', { [CARD]: { before, after }, 'story:card--dark': { after } });
    const read = await versions(CARD);
    expect(read.pictures.map(({ side }) => side)).toEqual(['after', 'before']);
    expect(read.variants.map(({ subject }) => subject)).toEqual(['story:card--dark']);
  });

  it('are read a page of builds at a time, with the picture an address names on every page', async () => {
    for (const hour of [10, 11, 12]) await push(`ci-${hour}`, { [CARD]: { after } }, { hour });
    await push('ci-old', { [CARD]: { after: { ...after, bytes: PREVIOUS } } }, { hour: 13 });
    const builds = (read: CatalogVersions): unknown[] => read.pictures.map(({ build }) => build);

    const first = await versions(CARD, { limit: '2' });
    expect(builds(first)).toEqual(['ci-old', 'ci-12']);
    const second = await versions(CARD, { limit: '2', after: first.next ?? '' });
    expect(builds(second)).toEqual(['ci-11', 'ci-10']);
    expect(second.next).toBeUndefined();

    const { id } = second.pictures[0]!;
    expect(builds(await versions(CARD, { limit: '1', picture: id, from: 'after:ci-10' }))).toEqual(['ci-old', 'ci-10']);
    expect(builds(await versions(CARD, { limit: '1', from: 'after:ci-10' }))).toEqual(['ci-old', 'ci-10']);
    // The build in the address is gone and another keeps the same picture.
    expect(builds(await versions(CARD, { limit: '1', picture: id, from: 'after:ci-gone' }))).toEqual(['ci-old', 'ci-12']);
  });

  it('are none, said as none, for a subject nothing keeps', async () => {
    expect(await versions('story:gone--x')).toEqual({ pictures: [], variants: [] });
  });
});

describe('the variants of a subject', () => {
  const variants = async (subject: string): Promise<string[]> =>
    (await versions(subject)).variants.map((variant) => variant.subject);

  it('are the other stories of its component and its widths, each with the picture the catalog shows', async () => {
    await push('ci-1', { 'story:card--dark': { after }, 'story:card-list--plain': { after } }, { commit: 'aaa', branch: 'main' });
    await push('ci-2', { [CARD]: { after }, [`${CARD}@375`]: { after } }, { hour: 11 });
    await put({ subject: 'story:card--sale' }, FIREFOX);

    const read = await versions(CARD);
    expect(read.variants.map(({ subject, picture }) => [subject, picture?.side, picture?.commit, picture?.branch, picture?.renderer.engine])).toEqual([
      ['story:card--dark', 'after', 'aaa', 'main', IDENTITY.engine],
      [`${CARD}@375`, 'after', 'abc123', 'feat/toolbar', IDENTITY.engine],
      ['story:card--sale', 'baseline', undefined, undefined, 'firefox-140'],
    ]);
  });

  it('are the other widths of a route, and not a route whose id only begins the same', async () => {
    await push('ci-1', { '/cart': { after }, '/cart@375': { after }, '/cart@1280': { after }, '/cart@home': { after }, '/cart2': { after } });
    expect(await variants('/cart@375')).toEqual(['/cart', '/cart@1280']);
  });

  it('are what the latest build read it as a variation of, from either end', async () => {
    const pair: VariationRecord = { subject: 'night', parent: 'day', how: 'declared', identical: false, bands: [], because: 'declared' };
    await push('ci-1', { day: { after }, night: { after } }, { variations: [pair] });
    expect(await variants('night')).toEqual(['day']);
    expect(await variants('day')).toEqual(['night']);
  });

  it('are listed without a picture when none is kept', async () => {
    await push('ci-1', { [CARD]: { after }, 'story:card--bare': {} });
    expect((await versions(CARD)).variants).toEqual([{ subject: 'story:card--bare' }]);
  });
});

describe('the versions route', () => {
  it('is read by a reviewer, and refuses what it cannot answer', async () => {
    const path = '/review/catalog/versions?subject=a';
    expect((await call(path, INGEST)).status).toBe(403);
    expect((await call(path, REVIEW, {})).status).toBe(405);
    expect((await call('/review/catalog/versions', REVIEW)).status).toBe(400);
    expect((await call(`${path}&limit=100000`, REVIEW)).status).toBe(400);
    expect((await call(`${path}&after=nonsense`, REVIEW)).status).toBe(400);
  });
});
