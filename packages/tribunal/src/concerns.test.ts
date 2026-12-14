// A concern: what a reviewer suspects about a render, kept apart from whether
// its baseline moves. Beside [`review.test.ts`](./review.test.ts), which decides.

import { beforeEach, describe, expect, it } from 'vitest';
import { createConcernStore, type ConcernStore } from './concerns.js';
import type { ReviewStore } from './review.js';
import { ReviewError } from './review.js';
import { POSTED, decideEverything, ingest, openReview } from './__fixtures__/review.js';
import type { SqliteD1 } from './testing.js';

const SUBJECT = 'story:todos--populated';

let db: SqliteD1;
let review: ReviewStore;
let concerns: ConcernStore;
let clock: Date;

beforeEach(async () => {
  clock = new Date(POSTED);
  ({ db, review } = await openReview(() => clock));
  concerns = createConcernStore({ db, project: 'todomvc', now: () => clock });
  await review.ingest(ingest());
});

describe('raising a concern', () => {
  it('records what was suspected, where, and on what evidence', async () => {
    const raised = await concerns.raise({
      build: 'ci-1001',
      subject: SUBJECT,
      title: 'Total moved below the fold',
      note: 'The order total sits under the promo banner now',
      hypothesis: 'The banner gained a margin',
      region: { x: 0, y: 1, width: 2, height: 1, component: 'CartSummary' },
      evidence: ['CartSummary.tsx:84', 'baseline'],
      by: 'marina',
    });

    expect(raised).toEqual({
      id: expect.any(Number),
      build: 'ci-1001',
      commit: 'abc123',
      branch: 'feat/toolbar',
      picture: { id: expect.stringContaining('todomvc/objects/'), side: 'after', held: true },
      subject: SUBJECT,
      title: 'Total moved below the fold',
      region: { x: 0, y: 1, width: 2, height: 1, component: 'CartSummary' },
      evidence: ['CartSummary.tsx:84', 'baseline'],
      by: 'marina',
      at: POSTED,
      state: 'open',
      events: [
        {
          state: 'open',
          by: 'marina',
          at: POSTED,
          note: 'The order total sits under the promo banner now',
          hypothesis: 'The banner gained a margin',
        },
      ],
    });
  });

  it('starts in the state the reviewer chose', async () => {
    const raised = await concerns.raise({
      build: 'ci-1001',
      subject: SUBJECT,
      title: 'Spacing',
      state: 'investigating',
      by: 'marina',
    });
    expect(raised.state).toBe('investigating');
  });

  it('keeps no region and no evidence as absent, not as empty', async () => {
    const raised = await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Spacing', by: 'marina' });
    expect(raised).not.toHaveProperty('region');
    expect(raised.evidence).toEqual([]);
    expect(raised.events[0]).not.toHaveProperty('note');
  });

  it('refuses a subject the build never reported', async () => {
    await expect(
      concerns.raise({ build: 'ci-1001', subject: 'story:nope', title: 'x', by: 'marina' }),
    ).rejects.toThrow(ReviewError);
  });

  it('leaves nothing behind when its first step could not be written', async () => {
    // A concern with no trail has no state, and the store refuses to read one
    // rather than invent `open`; the triggers refuse to delete it. So a raise is
    // both rows or neither, or one failed write breaks the subject for good.
    const failing = {
      ...db,
      prepare: (sql: string) =>
        sql.includes('INSERT INTO concern_events')
          ? db.prepare('INSERT INTO no_such_table VALUES (1)')
          : db.prepare(sql),
    };
    const broken = createConcernStore({ db: failing, project: 'todomvc', now: () => clock });

    await expect(broken.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Spacing', by: 'marina' })).rejects.toThrow();
    expect(await concerns.list({ subject: SUBJECT })).toEqual([]);
  });

  it('refuses an empty title', async () => {
    await expect(
      concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: '  ', by: 'marina' }),
    ).rejects.toThrow(/title/);
  });

  it('keeps a region with no component as a rectangle alone', async () => {
    const raised = await concerns.raise({
      build: 'ci-1001',
      subject: SUBJECT,
      title: 'Spacing',
      region: { x: 0, y: 1, width: 2, height: 1 },
      by: 'marina',
    });
    expect(raised.region).toEqual({ x: 0, y: 1, width: 2, height: 1 });
  });

  it('refuses a region whose component names nothing', async () => {
    for (const component of ['', 42]) {
      await expect(
        concerns.raise({
          build: 'ci-1001',
          subject: SUBJECT,
          title: 'x',
          region: { x: 0, y: 0, width: 4, height: 4, component } as never,
          by: 'marina',
        }),
      ).rejects.toThrow(/component/);
    }
  });

  it('refuses a region with no area', async () => {
    await expect(
      concerns.raise({
        build: 'ci-1001',
        subject: SUBJECT,
        title: 'x',
        region: { x: 0, y: 0, width: 0, height: 4 },
        by: 'marina',
      }),
    ).rejects.toThrow(/region/);
  });
});

describe('moving a concern', () => {
  it('appends each step, so the trail says who moved it and why', async () => {
    const raised = await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Spacing', by: 'marina' });
    clock = new Date(Date.parse(POSTED) + 60_000);
    await concerns.move(raised.id, { state: 'investigating', by: 'anton', hypothesis: 'Token drift' });
    clock = new Date(Date.parse(POSTED) + 120_000);
    const resolved = await concerns.move(raised.id, { state: 'resolved', by: 'anton', note: 'Intended' });

    expect(resolved.state).toBe('resolved');
    expect(resolved.events.map((event) => [event.state, event.by])).toEqual([
      ['open', 'marina'],
      ['investigating', 'anton'],
      ['resolved', 'anton'],
    ]);
  });

  it('keeps a note added without a state change', async () => {
    const raised = await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Spacing', by: 'marina' });
    const noted = await concerns.move(raised.id, { state: 'open', by: 'anton', note: 'Seen on mobile too' });
    expect(noted.events).toHaveLength(2);
    expect(noted.state).toBe('open');
  });

  it('refuses a concern this project never raised', async () => {
    await expect(concerns.move(999, { state: 'resolved', by: 'marina' })).rejects.toThrow(ReviewError);
  });

  it('refuses a step nobody can read back', async () => {
    const raised = await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Spacing', by: 'marina' });
    await expect(
      concerns.move(raised.id, { state: 'closed' as never, by: 'marina' }),
    ).rejects.toThrow(/state/);
  });
});

describe('reading concerns', () => {
  it('answers by subject and by state', async () => {
    const one = await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'One', by: 'marina' });
    await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Two', by: 'marina' });
    await concerns.move(one.id, { state: 'resolved', by: 'marina' });

    expect((await concerns.list({ subject: SUBJECT })).map((c) => c.title)).toEqual(['One', 'Two']);
    expect((await concerns.list({ state: 'open' })).map((c) => c.title)).toEqual(['Two']);
    expect(await concerns.list({ subject: 'story:other' })).toEqual([]);
  });

  it('follows the subject into later builds', async () => {
    // A concern is about a render, not about one upload of it. The next build of
    // the same subject is where somebody checks whether it still holds.
    await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Spacing', by: 'marina' });
    await review.ingest(ingest({ build: 'ci-1002' }));

    expect((await concerns.list({ seenIn: 'ci-1002' })).map((c) => c.build)).toEqual(['ci-1001']);
    expect(await concerns.list({ seenIn: 'ci-9999' })).toEqual([]);
  });

  it('survives an approval of the same subject', async () => {
    // Accepting a baseline answers whether the pixels move. It does not answer
    // whether the suspicion was right, and erasing one with the other is how a
    // concern disappears on the click that was meant to defer it.
    await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Spacing', by: 'marina' });
    await review.decide({ build: 'ci-1001', subject: SUBJECT, decision: 'approved', by: 'marina' });

    expect((await concerns.list({ subject: SUBJECT }))[0]?.state).toBe('open');
  });

  it('outlives the sweep that removes the build it was raised in', async () => {
    await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Spacing', by: 'marina' });
    await decideEverything(review);

    clock = new Date('2027-06-01T12:00:00.000Z');
    expect((await review.sweep(30)).builds).toBe(1);
    expect((await concerns.list({ subject: SUBJECT })).map((c) => c.title)).toEqual(['Spacing']);
  });

  it('cannot be rewritten or deleted under the store', async () => {
    await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Spacing', by: 'marina' });
    await expect(db.prepare(`UPDATE concerns SET title = 'other'`).bind().run()).rejects.toThrow(/append-only/);
    await expect(db.prepare('DELETE FROM concern_events').bind().run()).rejects.toThrow(/append-only/);
  });

  it('counts the open, investigating and resolved concerns on what a build showed', async () => {
    const one = await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'One', by: 'marina' });
    await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Two', by: 'marina' });
    await concerns.move(one.id, { state: 'investigating', by: 'marina' });

    expect(await concerns.tally('ci-1001')).toEqual({ open: 1, investigating: 1, resolved: 0, noted: 0 });
  });
});

describe('a note on any picture still kept', () => {
  /** Approves the change and sweeps its build, so only the baseline holds the picture. */
  async function onlyTheBaseline(): Promise<string> {
    await review.decide({ build: 'ci-1001', subject: SUBJECT, decision: 'approved', by: 'marina' });
    clock = new Date('2027-06-01T12:00:00.000Z');
    expect((await review.sweep(30)).builds).toBe(1);
    const row = await db.prepare('SELECT object_key FROM baselines WHERE subject = ?').bind(SUBJECT).first<{ object_key: string }>();
    return row!.object_key;
  }

  it('is raised on a baseline that no kept build reports', async () => {
    const picture = await onlyTheBaseline();
    const raised = await concerns.raise({ picture, subject: SUBJECT, title: 'Good empty state', by: 'marina' });

    expect(raised).not.toHaveProperty('build');
    expect(raised.picture).toEqual({ id: picture, side: 'baseline', held: true });
    expect((await concerns.list({ subject: SUBJECT })).map((c) => c.title)).toEqual(['Good empty state']);
  });

  it('is raised by its picture on the newest kept build that has it, when no baseline does', async () => {
    const first = await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'One', by: 'marina' });
    await decideEverything(review);
    clock = new Date('2027-06-01T12:00:00.000Z');
    await review.ingest(ingest({ build: 'ci-1002', commit: 'def456', branch: 'feat/again' }));
    expect((await review.sweep(30)).builds).toBe(1);
    const [swept] = await concerns.list({ subject: SUBJECT });
    expect(swept).toMatchObject({ expired: true, picture: { held: true } });

    const another = await concerns.raise({ picture: first.picture!.id, subject: SUBJECT, title: 'Two', by: 'marina' });
    expect(another).toMatchObject({ build: 'ci-1002', commit: 'def456', branch: 'feat/again', picture: first.picture });
  });

  it('is on the before picture when its build kept no other and no side is named', async () => {
    const { before } = ingest().images![SUBJECT]!;
    await review.ingest(ingest({ build: 'ci-1002', images: { [SUBJECT]: { before: before! } } }));

    const raised = await concerns.raise({ build: 'ci-1002', subject: SUBJECT, title: 'Was better', by: 'marina' });
    expect(raised.picture).toMatchObject({ side: 'before', held: true });
  });

  it('is refused on a picture not kept for that subject', async () => {
    const picture = await onlyTheBaseline();
    const raise = (subject: string, id: string): Promise<unknown> =>
      concerns.raise({ picture: id, subject, title: 'x', by: 'marina' });

    await expect(raise(SUBJECT, 'todomvc/objects/none.png')).rejects.toThrow(/no picture .* kept/);
    await expect(raise('story:toolbar', picture)).rejects.toThrow(/no picture .* kept/);
  });

  it('is refused on a side its build kept no picture of', async () => {
    await expect(
      concerns.raise({ build: 'ci-1001', side: 'before', subject: 'story:toolbar', title: 'x', by: 'marina' }),
    ).rejects.toThrow(/no before picture/);
  });

  it('is on the picture its writer saw, and refused once its build was pushed again without it', async () => {
    const about = { build: 'ci-1001', subject: SUBJECT, by: 'marina' };
    const seen = (await concerns.raise({ ...about, title: 'One' })).picture!.id;
    const was = (await concerns.raise({ ...about, side: 'before', title: 'Two' })).picture!.id;
    expect(await concerns.raise({ ...about, picture: was, title: 'Three' })).toMatchObject({
      build: 'ci-1001',
      commit: 'abc123',
      picture: { id: was, side: 'before' },
    });

    const { before } = ingest().images![SUBJECT]!;
    await review.ingest(ingest({ images: { [SUBJECT]: { before: before! } } }));
    await expect(concerns.raise({ ...about, picture: seen, title: 'Four' })).rejects.toThrow(/no longer has the picture/);
    await expect(concerns.raise({ ...about, side: 'after', picture: was, title: 'Five' })).rejects.toThrow(/no longer has the picture/);
  });

  it('reads back its commit, branch and picture once its build is swept, and says the picture is gone', async () => {
    const before = await concerns.raise({ build: 'ci-1001', side: 'before', subject: SUBJECT, title: 'Was better', by: 'marina' });
    expect(before).toMatchObject({ commit: 'abc123', branch: 'feat/toolbar', picture: { side: 'before', held: true } });
    await decideEverything(review);
    clock = new Date('2027-06-01T12:00:00.000Z');
    expect((await review.sweep(30)).builds).toBe(1);

    const [after] = await concerns.list({ subject: SUBJECT });
    expect(after).toEqual({ ...before, expired: true, picture: { ...before.picture, held: false } });
  });

  it('asks for nothing as noted, and is opened later', async () => {
    const noted = await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Nice', state: 'noted', by: 'marina' });
    expect(noted.state).toBe('noted');
    expect(await concerns.tally('ci-1001')).toEqual({ open: 0, investigating: 0, resolved: 0, noted: 1 });

    expect((await concerns.move(noted.id, { state: 'open', by: 'anton' })).state).toBe('open');
  });

  it('is found by words in its title, its subject or its trail, in any case', async () => {
    const one = await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title: 'Banner margin', by: 'marina' });
    await concerns.raise({ build: 'ci-1001', subject: 'story:toolbar', title: 'Icons', hypothesis: 'Token drift', by: 'marina' });
    await concerns.move(one.id, { state: 'open', by: 'anton', note: 'Seen on 100% of phones' });
    const found = async (query: string): Promise<string[]> => (await concerns.list({ query })).map((c) => c.title);

    expect(await found('margin BANNER')).toEqual(['Banner margin']);
    expect(await found('phones margin')).toEqual(['Banner margin']);
    expect(await found('100%')).toEqual(['Banner margin']);
    expect(await found('drift')).toEqual(['Icons']);
    expect(await found('toolbar')).toEqual(['Icons']);
    expect(await found('margin drift')).toEqual([]);
  });

  it('is read a page at a time from the newest, each page in the order raised', async () => {
    for (const title of ['1', '2', '3', '4', '5']) {
      await concerns.raise({ build: 'ci-1001', subject: SUBJECT, title, state: title === '4' ? 'noted' : 'open', by: 'marina' });
    }
    const pages: string[][] = [];
    let before: number | undefined;
    do {
      const page = await concerns.page({ state: 'open', limit: 2, before });
      pages.push(page.concerns.map((c) => c.title));
      before = page.next;
    } while (before !== undefined);

    expect(pages).toEqual([['3', '5'], ['1', '2']]);
  });
});
