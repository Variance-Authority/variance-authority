import { beforeEach, describe, expect, it } from 'vitest';
import { replaying } from '../../../tools/tla-plan-replaying.js';
import type { D1PreparedLike } from './bindings.js';
import snapshotCases from './sweep-history-read.cases.json' with { type: 'json' };
import { createTribunal, type Tribunal } from './worker.js';
import { bearerPolicy, createMemoryR2, createSqliteD1, type MemoryR2, type SqliteD1 } from './testing.js';

/**
 * Every path the history protocol defines, served by this deployment.
 *
 * Split from [`worker.test.ts`](./worker.test.ts) because the questions differ:
 * that file asks whether the routes are the ones the clients address and whether
 * the capabilities hold, and this one asks whether a run pointed at a tribunal
 * for history gets the same record it would get from
 * `@variance-authority/server`. Three of these routes were unserved and two
 * fields were dropped on the way in, and none of it presented as an error — a
 * missing `current` is every component reading as new, a missing `approvals` is
 * every component reading as never changed, and a dropped `swept` is a flake rate
 * with no denominator. Silence in all three directions, and all three of them
 * sound like a stable suite.
 */

const INGEST = 'ingest-token-0123456789';
const REVIEW = 'review-token-0123456789';

let db: SqliteD1;
let bucket: MemoryR2;
let worker: Tribunal;

beforeEach(async () => {
  db = await createSqliteD1();
  bucket = createMemoryR2();
  worker = createTribunal({
    db,
    bucket,
    project: 'todomvc',
    policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
  });
});

function call(
  path: string,
  init: { token?: string; method?: string; body?: unknown } = {},
): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (init.token !== undefined) headers['authorization'] = `Bearer ${init.token}`;

  return worker.fetch(
    new Request(`https://variance.example.com${path}`, {
      method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
      headers,
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    }),
  );
}

describe('the whole history protocol, not the half a run happens to call first', () => {
  const run = (id: string, extra: Record<string, unknown> = {}) => ({
    project: 'todomvc',
    run: id,
    commit: `c-${id}`,
    profile: 'chromium',
    at: '2026-06-01T00:00:00.000Z',
    ...extra,
  });

  const observation = (id: string, hash: string) => ({
    project: 'todomvc',
    subject: 'story:card',
    component: 'Button',
    band: 'style',
    hash,
    profile: 'chromium',
    commit: `c-${id}`,
    run: id,
    at: '2026-06-01T00:00:00.000Z',
    accepted: false,
  });

  it('answers what a subject last read, so the next run can tell a change from a first sighting', async () => {
    await call('/v1/observations', {
      token: INGEST,
      body: { run: run('r-1'), observations: [observation('r-1', 'aaaa')], tokens: [] },
    });

    const current = (await (
      await call('/v1/current?project=todomvc', {
        token: INGEST,
        body: { subjects: ['story:card'] },
      })
    ).json()) as { observations: readonly { hash: string }[] };

    // Without this route a run has nothing to compare against, so every
    // component it reads is "new" and drift is never detected — the failure is
    // silent and looks like a stable suite.
    expect(current.observations.map((row) => row.hash)).toEqual(['aaaa']);
  });

  it('refuses a subject list longer than one request may carry rather than answering the first 200', async () => {
    const response = await call('/v1/current', {
      token: INGEST,
      body: { subjects: Array.from({ length: 201 }, (_, index) => `story:${index}`) },
    });

    // A trimmed answer is worse than no answer: a missing previous row is
    // indistinguishable from a hash never recorded, so the run appends a change
    // that did not happen to a store that does not forget.
    expect(response.status).toBe(400);
    expect(await response.text()).toMatch(/splits its list/);
  });

  it('records an approval, which is the only way churn learns anything shipped', async () => {
    await call('/v1/observations', {
      token: INGEST,
      body: { run: run('r-1'), observations: [observation('r-1', 'aaaa')], tokens: [] },
    });
    await call('/v1/observations', {
      token: INGEST,
      body: { run: run('r-2'), observations: [observation('r-2', 'bbbb')], tokens: [] },
    });

    expect(
      (
        await call('/v1/approvals', {
          token: INGEST,
          body: {
            approvals: [
              {
                project: 'todomvc',
                subject: 'story:card',
                run: 'r-2',
                at: '2026-06-02T00:00:00.000Z',
                by: 'marina',
              },
            ],
          },
        })
      ).status,
    ).toBe(204);

    const churn = (await (
      await call('/v1/churn?project=todomvc&component=Button', { token: REVIEW })
    ).json()) as { changedRuns: number };

    // Every observation is written unapproved — a run has not been reviewed at
    // the moment it writes — so a deployment that could not take approvals
    // answers "never changed" about a component that changed every week.
    expect(churn.changedRuns).toBe(1);
  });

  it('keeps an instability and the sweep that looked for it, which are the two halves of a rate', async () => {
    const recorded = await call('/v1/observations', {
      token: INGEST,
      body: {
        run: run('r-1', { swept: true, examinedSubjects: ['story:card'] }),
        observations: [observation('r-1', 'aaaa')],
        tokens: [],
        instabilities: [
          {
            project: 'todomvc',
            subject: 'story:card',
            component: 'Button',
            band: 'texture',
            profile: 'chromium',
            commit: 'c-r-1',
            run: 'r-1',
            at: '2026-06-01T00:00:00.000Z',
          },
        ],
      },
    });

    expect(recorded.status).toBe(204);

    const other = await call('/v1/observations', {
      token: INGEST,
      body: { run: run('r-2', { swept: true, examinedSubjects: ['story:other'] }), observations: [], tokens: [], instabilities: [] },
    });
    expect(other.status).toBe(204);

    const sameRun = await call('/v1/observations', {
      token: INGEST,
      body: { run: run('r-1', { swept: true, examinedSubjects: ['story:other'] }), observations: [], tokens: [], instabilities: [] },
    });
    expect(sameRun.status).toBe(204);

    const flakiness = (await (
      await call('/v1/flakiness?project=todomvc&subject=story:card', { token: REVIEW })
    ).json()) as { occurrences: number; sweeps: number; rate?: number };

    expect(flakiness).toMatchObject({ occurrences: 1, sweeps: 1, rate: 1 });
    const otherSubject = await call('/v1/flakiness?project=todomvc&subject=story:other', { token: REVIEW });
    expect(await otherSubject.json()).toMatchObject({ occurrences: 0, sweeps: 2, rate: 0 });
  });

  it('reports no rate at all when nothing ever read the subject twice', async () => {
    await call('/v1/observations', {
      token: INGEST,
      body: { run: run('r-1'), observations: [observation('r-1', 'aaaa')], tokens: [] },
    });

    const flakiness = (await (
      await call('/v1/flakiness?project=todomvc&subject=story:card', { token: REVIEW })
    ).json()) as { sweeps: number; rate?: number };

    // `swept` absent must not become `swept: false` on the way in, and no sweep
    // must not become a rate of zero: one says nobody looked and the other says
    // somebody looked and found nothing.
    expect(flakiness.sweeps).toBe(0);
    expect(flakiness.rate).toBeUndefined();
  });

  it.each([undefined, null])('requires a reported outcome to count a scoped sweep (%s)', async (instabilities) => {
    const scoped = run('r-1', { swept: true, examinedSubjects: ['story:card'] });
    const body = { run: scoped, observations: [], tokens: [] };
    const read = () => call('/v1/flakiness?project=todomvc&subject=story:card', { token: REVIEW });
    const unreported = await call('/v1/observations', { token: INGEST, body: { ...body, instabilities } });
    expect(unreported.status).toBe(204);
    const unknown = await (await read()).json();
    expect(unknown).toMatchObject({ runs: 1, sweeps: 0 });
    expect(unknown).not.toHaveProperty('rate');

    const reported = await call('/v1/observations', { token: INGEST, body: { ...body, instabilities: [] } });
    expect(reported.status).toBe(204);
    expect(await (await read()).json()).toMatchObject({ runs: 1, sweeps: 1, rate: 0 });
  });

  /** @spec TLA+ ../../../tools/tla-test-plans/evidence/SweepHistoryRead.tla */
  it.each(snapshotCases)('reads one snapshot when the commit precedes the read: $appendBeforeRead', async (exported) => {
    const plan = replaying(exported);
    const scoped = run('concurrent', { swept: true, examinedSubjects: ['story:card'] });
    const commit = async () => {
      const result = await call('/v1/observations', {
        token: INGEST,
        body: { run: scoped, observations: [], tokens: [],
          instabilities: [{ ...scoped, subject: 'story:card', component: 'Card' }] },
      });
      expect(result.status).toBe(204);
    };
    let committed = plan.appendBeforeRead;
    if (committed) await commit();
    const intercept = (statement: D1PreparedLike): D1PreparedLike => ({
      ...statement,
      bind: (...values) => intercept(statement.bind(...values)),
      async all<Row>() {
        const result = await statement.all<Row>();
        if (!committed) {
          committed = true;
          await commit();
        }
        return result;
      },
    });
    const reader = createTribunal({
      db: {
        ...db,
        prepare(sql) {
          const statement = db.prepare(sql);
          return /FROM instabilities/.test(sql) ? intercept(statement) : statement;
        },
      },
      bucket, project: 'todomvc', policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
    });
    const read = () => reader.fetch(new Request(
      'https://variance.example.com/v1/flakiness?subject=story:card',
      { headers: { authorization: `Bearer ${REVIEW}` } },
    ));
    const first = await (await read()).json();
    expect(committed).toBe(true);
    const causes = [{ component: 'Card', runs: 1 }];
    expect(first).toMatchObject({
      runs: plan.runs, sweeps: plan.sweeps, occurrences: plan.occurrences,
      causes: plan.appendBeforeRead ? causes : [], omittedRuns: 0, omittedOccurrences: 0,
    });
    if (plan.appendBeforeRead) expect(first).toHaveProperty('rate', 1);
    else expect(first).not.toHaveProperty('rate');
    expect(await (await read()).json()).toMatchObject({
      runs: 1, sweeps: 1, occurrences: 1, rate: 1, causes: [{ component: 'Card', runs: 1 }],
    });
  });

  it('limits the number of workflows while retaining the outcome of each', async () => {
    const scoped = run('r-1', { swept: true, examinedSubjects: ['story:card'] });
    for (const [run, instabilities] of [
      [scoped, [{ ...scoped, subject: 'story:card' }]],
      [{ ...scoped, at: '2026-06-02T00:00:00.000Z' }, []],
    ] as const) {
      const response = await call('/v1/observations', {
        token: INGEST, body: { run, observations: [], tokens: [], instabilities },
      });
      expect(response.status).toBe(204);
    }
    const response = await call('/v1/flakiness?project=todomvc&subject=story:card&limit=1', { token: REVIEW });
    expect(await response.json()).toMatchObject({ sweeps: 1, rate: 1, lastAt: scoped.at });
  });

  it('refuses an instability from another instant in a scoped sweep append', async () => {
    const scoped = run('r-1', { swept: true, examinedSubjects: ['story:card'] });
    const response = await call('/v1/observations', {
      token: INGEST,
      body: {
        run: scoped, observations: [], tokens: [],
        instabilities: [{ ...scoped, subject: 'story:card', at: '2026-06-01T00:00:01.000Z' }],
      },
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('must have the same timestamp as the sweep');
  });

  it('refuses to record sweep scope on an ordinary run', async () => {
    const response = await call('/v1/observations', {
      token: INGEST,
      body: { run: run('r-1', { swept: false, examinedSubjects: ['story:card'] }), observations: [], tokens: [] },
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('examinedSubjects requires a sweep');
  });

  it('refuses an instability whose component is an empty string', async () => {
    const response = await call('/v1/observations', {
      token: INGEST,
      body: {
        run: run('r-3'),
        observations: [],
        tokens: [],
        instabilities: [
          {
            project: 'todomvc',
            subject: 'story:card',
            component: '',
            profile: 'chromium',
            commit: 'c-r-3',
            run: 'r-3',
            at: '2026-06-01T00:00:00.000Z',
          },
        ],
      },
    });

    // Stored, it comes back as a component named "" — a claim about the page
    // rather than about the collector that could not name one.
    expect(response.status).toBe(400);
    expect(await response.text()).toMatch(/non-empty string when present/);
  });

  it('lets the review token read a derived answer and never write one', async () => {
    // The browser drawing a review page holds this token, and a reviewer needs
    // the history to know whether the difference in front of them is the third
    // this week or the first this year.
    for (const path of [
      '/v1/churn?component=Button',
      '/v1/reach?component=Button',
      '/v1/flakiness?subject=story:card',
      '/v1/value-journey?token=colour.brand',
      '/v1/last-changed?subject=story:card&component=Button',
    ]) {
      expect((await call(path, { token: REVIEW })).status).toBe(200);
    }

    for (const [path, body] of [
      ['/v1/observations', { run: run('r-9'), observations: [], tokens: [] }],
      ['/v1/approvals', { approvals: [] }],
      ['/v1/current', { subjects: ['story:card'] }],
    ] as const) {
      expect((await call(path, { token: REVIEW, body })).status).toBe(403);
    }
  });
});
