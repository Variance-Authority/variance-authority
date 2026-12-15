// What a subject can be compared with, through the whole handler and the real
// SQL: its baselines, the pictures of each kept build, and its variants.

import { beforeEach, describe, expect, it } from 'vitest';
import type { ObservationRecord, VariationRecord } from '@variance-authority/report';
import { readVersions, type CatalogVersions } from './catalog-versions.js';
import type { BuildDetail } from './review-types.js';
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
  { hour = 10, minute = 0, variations, signals, ...run }: {
    hour?: number;
    minute?: number;
    variations?: readonly VariationRecord[];
    signals?: ObservationRecord['signals'];
    commit?: string;
    branch?: string;
  } = {},
): Promise<void> {
  const observations = Object.keys(images).map(
    (subject): ObservationRecord => ({
      subject,
      verdict: 'changed',
      because: 'moved',
      changedPixels: 1,
      regions: [],
      ...(signals === undefined ? {} : { signals }),
    }),
  );
  const at = new Date(Date.UTC(2026, 5, 1, hour, minute)).toISOString();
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
  pictures.map(({ side, build, commit, branch, renderer }) => [side, build, commit, branch, renderer?.engine]);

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
    for (let n = 0; n < 103; n += 1) {
      await push(`ci-${n}`, { [CARD]: { after: n < 3 ? after : { ...after, bytes: PREVIOUS } } }, { minute: n });
    }
    const builds = (read: CatalogVersions): unknown[] => read.pictures.map(({ build }) => build);
    const newest = Array.from({ length: 100 }, (_, n) => `ci-${102 - n}`);

    const first = await versions(CARD);
    expect(builds(first)).toEqual(newest);
    const second = await versions(CARD, { after: first.next ?? '' });
    expect(builds(second)).toEqual(['ci-2', 'ci-1', 'ci-0']);
    expect(second.next).toBeUndefined();

    const { id } = second.pictures[0]!;
    expect(builds(await versions(CARD, { picture: id, from: 'after:ci-0' }))).toEqual([...newest, 'ci-0']);
    // The build in the address is gone and another keeps the same picture.
    expect(builds(await versions(CARD, { picture: id, from: 'after:ci-gone' }))).toEqual([...newest, 'ci-2']);
  });

  it('come with the baselines and the variants on the first page only', async () => {
    for (let n = 0; n < 101; n += 1) await push(`ci-${n}`, { [CARD]: { after }, 'story:card--dark': { after } }, { minute: n });
    await put({ subject: CARD });
    const first = await versions(CARD);
    expect(first.pictures.slice(0, 2).map(({ from }) => from)).toEqual([expect.stringMatching(/^baseline:/), 'after:ci-100']);
    expect(first.variants).toHaveLength(1);

    const second = await versions(CARD, { after: first.next ?? '' });
    expect(second.pictures.map(({ from }) => from)).toEqual(['after:ci-0']);
    expect(second).not.toHaveProperty('variants');
  });

  describe('whose renderer moved under a build', () => {
    const moved = ['engine chromium@130 → chromium@131'];
    const ofBefore = async (signals: ObservationRecord['signals']): Promise<unknown> => {
      // Both drew the same bytes, and neither is what the run compared with.
      await push('ci-1', { [CARD]: { after: { ...after, bytes: PREVIOUS, identity: { ...IDENTITY, engine: 'chromium@129' } } } });
      await push('ci-2', { [CARD]: { before, after } }, { hour: 11, signals });
      const { renderer, moved } = (await versions(CARD)).pictures.find(({ from }) => from === 'before:ci-2')!;
      return [renderer?.engine, moved];
    };

    it('give the before what the run says moved, and no renderer found elsewhere', async () => {
      expect(await ofBefore({ identity: 'machine', moved })).toEqual([undefined, moved]);
    });

    it('give it neither when the run did not say what moved', async () => {
      expect(await ofBefore({ identity: 'machine' })).toEqual([undefined, undefined]);
    });

    it('give it the renderer of its build when only the recipe moved', async () => {
      expect(await ofBefore({ identity: 'recipe', moved: ['recipe a → b'] })).toEqual([IDENTITY.engine, undefined]);
    });
  });

  it('name the build whose approval made the baseline, before an older one that drew the same picture', async () => {
    const approve = async (build: string): Promise<void> => {
      const path = `/review/builds/${build}/subjects/${encodeURIComponent(CARD)}/decision`;
      const answer = await call(path, REVIEW, { decision: 'approved', by: 'marina' });
      expect(answer.status).toBe(200);
    };
    const baselines = async (): Promise<unknown> =>
      told(await versions(CARD)).filter(([side]) => side === 'baseline').map(([, ...rest]) => rest);

    await push('ci-1', { [CARD]: { after } }, { commit: 'aaa', branch: 'feat/abandoned' });
    await push('ci-2', { [CARD]: { after } }, { hour: 11, commit: 'bbb', branch: 'feat/approved' });
    await approve('ci-2');
    expect(await baselines()).toEqual([['ci-2', 'bbb', 'feat/approved', IDENTITY.engine]]);

    await push('ci-3', { [CARD]: { after: { ...after, identity: FIREFOX } } }, { hour: 12, commit: 'ccc', branch: 'feat/firefox' });
    await approve('ci-3');
    expect(await baselines()).toEqual(
      expect.arrayContaining([
        ['ci-2', 'bbb', 'feat/approved', IDENTITY.engine],
        ['ci-3', 'ccc', 'feat/firefox', 'firefox-140'],
      ]),
    );
  });

  it('have the ids a build gives for its two sides, and a build pushed again gives new ones', async () => {
    const sides = async (): Promise<unknown> => {
      const detail = (await (await call('/review/builds/ci-1', REVIEW)).json()) as BuildDetail;
      return detail.subjects[0]?.pictures;
    };
    await push('ci-1', { [CARD]: { before, after } });
    const was = await sides();
    const [kept, old] = (await versions(CARD)).pictures;
    expect(was).toEqual({ before: old?.id, after: kept?.id });

    await push('ci-1', { [CARD]: { after: { ...after, bytes: PREVIOUS } } });
    expect(await sides()).toEqual({ after: old?.id });
    const { pictures } = await versions(CARD, { picture: kept?.id ?? '', from: 'after:ci-1' });
    expect(pictures.map(({ id }) => id)).not.toContain(kept?.id);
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
    expect(read.variants.map(({ subject, picture }) => [subject, picture?.side, picture?.commit, picture?.branch, picture?.renderer?.engine])).toEqual([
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
  it('seeks the variations of one build, however many builds are kept', async () => {
    const db = await createSqliteD1();
    let related = '';
    const prepare = (sql: string): ReturnType<typeof db.prepare> => {
      if (sql.includes('build_variations')) related = sql;
      return db.prepare(sql);
    };
    await readVersions({ ...db, prepare }, 'shop', { subject: CARD });

    const plan = await db.prepare(`EXPLAIN QUERY PLAN ${related}`).bind('shop', CARD, CARD, 'a', 'b').all<{ detail: string }>();
    const steps = plan.results.map(({ detail }) => detail);
    const variations = steps.filter((step) => step.startsWith('SEARCH v '));
    expect(variations).toHaveLength(2);
    for (const step of variations) expect(step).toContain('(project=? AND build=?');
    const subjects = steps.filter((step) => step.startsWith('SEARCH subjects '));
    expect(subjects.length).toBeGreaterThan(0);
    for (const step of subjects) expect(step).toContain('(project=? AND subject');
  });

  it('is read by a reviewer, and refuses what it cannot answer', async () => {
    const path = '/review/catalog/versions?subject=a';
    expect((await call(path, INGEST)).status).toBe(403);
    expect((await call(path, REVIEW, {})).status).toBe(405);
    expect((await call('/review/catalog/versions', REVIEW)).status).toBe(400);
    expect((await call(`${path}&after=nonsense`, REVIEW)).status).toBe(400);
    expect((await call('/review/catalog/nothing', REVIEW)).status).toBe(404);
  });
});
