import { afterEach, describe, expect, it } from 'vitest';
import { replaying } from '../../../tools/tla-plan-replaying.js';
import type { Digest } from '@variance-authority/core/format';
import {
  CHURN_PATH,
  CURRENT_PATH,
  LAST_CHANGED_PATH,
  MAX_CURRENT_SUBJECTS,
  OBSERVATIONS_PATH,
  REACH_PATH,
  VALUE_JOURNEY_PATH,
  isKept,
  observationsFrom,
  type Observation,
  type RunRecord,
  type TokenValue,
} from '@variance-authority/history';
import { createHttpHistoryStore } from '@variance-authority/history/client';
import { createSqliteBackend } from './backend-sqlite.js';
import type { HistoryBackend } from './backend.js';
import { serveHistory, type HistoryService } from './http.js';
import sweepHistory from './sweep-history.cases.json' with { type: 'json' };

/**
 * The socket, and the two things it is allowed to say to a stranger.
 *
 * The auth tests below are not box-ticking. A history service holds every
 * observation an operator's runs ever produced — subject names, component names,
 * file paths — so the interesting question is not whether a bad token is refused
 * but whether the refusal *says anything*. A 404 for an unknown path and a 401
 * for a known one is a map of the API handed to somebody holding nothing.
 *
 * The round trip is run through the real client from `@variance-authority/history`
 * rather than through hand-written fetches, because the failure worth catching is
 * the two halves of one protocol drifting apart. A field this service renames is
 * a field the client rejects, and a test that spoke the service's own dialect
 * back to it would pass through that.
 */

const TOKEN = 'a-very-long-operator-token';

const services: HistoryService[] = [];
const backends: HistoryBackend[] = [];

afterEach(async () => {
  for (const service of services.splice(0)) await service.close();
  for (const backend of backends.splice(0)) await backend.close();
});

async function serve(): Promise<{ url: string; backend: HistoryBackend }> {
  const backend = createSqliteBackend({ path: ':memory:' });
  backends.push(backend);
  const service = await serveHistory({ backend, token: TOKEN });
  services.push(service);
  return { url: service.url, backend };
}

function run(fields: Partial<RunRecord> = {}): RunRecord {
  return {
    project: 'shop',
    run: 'run-1',
    commit: 'aaaa',
    profile: 'chromium',
    at: '2026-03-01T10:00:00.000Z',
    ...fields,
  } as RunRecord;
}

function observation(fields: Partial<Observation> = {}): Observation {
  return {
    project: 'shop',
    subject: 'checkout',
    component: 'Button',
    band: 'structure',
    hash: 'h-1' as Digest,
    profile: 'chromium',
    commit: 'aaaa',
    run: 'run-1',
    at: '2026-03-01T10:00:00.000Z',
    accepted: true,
    file: 'src/Button.tsx',
    ...fields,
  } as Observation;
}

function token(fields: Partial<TokenValue> = {}): TokenValue {
  return {
    project: 'shop',
    token: '--va-space-3',
    value: '12px',
    commit: 'aaaa',
    at: '2026-03-01T10:00:00.000Z',
    ...fields,
  } as TokenValue;
}

const authorized = { authorization: `Bearer ${TOKEN}` };

describe('authentication', () => {
  it('refuses a request with no token and one with a wrong token identically', async () => {
    // Any difference between the two is a signal that a token was *nearly* right.
    const { url } = await serve();
    const path = `${url}${LAST_CHANGED_PATH}?subject=checkout&component=Button`;

    const missing = await fetch(path);
    const wrong = await fetch(path, { headers: { authorization: 'Bearer nearly-the-token' } });

    expect([missing.status, wrong.status]).toEqual([401, 401]);
    expect(await missing.json()).toEqual(await wrong.json());
    expect(missing.headers.get('www-authenticate')).toBe('Bearer');
  });

  it('answers an unknown path to an unauthenticated caller exactly as it answers a real one', async () => {
    // Authentication happens before routing. A 404 here would tell somebody
    // holding no token which paths this service serves; on a subject query it
    // would tell them the subject exists.
    const { url } = await serve();

    const real = await fetch(`${url}${CHURN_PATH}?component=Button`);
    const imaginary = await fetch(`${url}/v1/there-is-no-such-route`);

    expect([real.status, imaginary.status]).toEqual([401, 401]);
    expect(await real.json()).toEqual(await imaginary.json());
  });

  it('reveals the route list only to a caller that authenticated', async () => {
    const { url } = await serve();
    const response = await fetch(`${url}/v1/there-is-no-such-route`, { headers: authorized });

    expect(response.status).toBe(404);
    expect(JSON.stringify(await response.json())).toContain(OBSERVATIONS_PATH);
  });

  it('refuses to start at all with an empty token', async () => {
    // A service listening without authentication is worse than one that will not
    // start: it works, and nothing about it looks wrong.
    const backend = createSqliteBackend({ path: ':memory:' });
    backends.push(backend);

    await expect(serveHistory({ backend, token: '  ' })).rejects.toThrow(/not authenticated/);
  });
});

describe('the wire, spoken by the real client', () => {
  it('carries a write and every question back unchanged', async () => {
    const { url } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });

    const row = observation();
    await store.record(run(), [row], [token()]);

    const last = await store.lastChanged('checkout', 'Button');
    expect(isKept(last) ? last : null).toEqual(row);

    const churn = await store.churn('Button', {});
    expect(isKept(churn) && [churn.runs, churn.changedRuns]).toEqual([1, 1]);

    // Approved over the wire, because that is the only way it ever happens — and
    // asked once before, because a journey is made of the runs somebody agreed to
    // ship and nobody had agreed to anything yet.
    const unapproved = await store.valueJourney('--va-space-3', {});
    expect(isKept(unapproved) && unapproved.values).toEqual([]);

    await store.approve([
      { project: 'shop', subject: 'checkout', run: 'run-1', at: '2026-04-01T10:00:00.000Z' },
    ]);

    const journey = await store.valueJourney('--va-space-3', {});
    expect(isKept(journey) && journey.values.map((value) => value.value)).toEqual(['12px']);

    const reach = await store.reach('Button', {});
    expect(isKept(reach) && reach.subjects).toEqual(['checkout']);
  });

  it('reports a limit in the answer rather than returning a quietly shorter history', async () => {
    // The rule this service is least allowed to break: a capped answer that does
    // not say it was capped reads as a complete one, and a drift total over a
    // truncated window is a lower bound its reader will treat as the whole.
    const { url } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });

    for (const index of [1, 2, 3, 4]) {
      const at = `2026-03-0${index}T10:00:00.000Z`;
      await store.record(
        run({ run: `r${index}`, commit: `c${index}`, at }),
        [observation({ run: `r${index}`, commit: `c${index}`, at, hash: `h${index}` as Digest })],
        [token({ commit: `c${index}`, at, value: `${10 + index * 2}px` })],
      );
    }

    const journey = await store.valueJourney('--va-space-3', { limit: 2 });
    expect(isKept(journey) && journey.omitted).toBe(2);

    const churn = await store.churn('Button', { limit: 2 });
    expect(isKept(churn) && [churn.runs, churn.omittedRuns]).toEqual([2, 2]);
  });

  it('scopes a query to one project when the client is scoped to one', async () => {
    // An unscoped query on a shared deployment blends two products' `Button` into
    // one rate, and nothing in the answer would show it.
    const { url } = await serve();
    const shop = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });
    const admin = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'admin' });

    await shop.record(run(), [observation()], []);
    await admin.record(
      run({ project: 'admin', run: 'other' }),
      [observation({ project: 'admin', run: 'other', subject: 'users' })],
      [],
    );

    const shopReach = await shop.reach('Button', {});
    const adminReach = await admin.reach('Button', {});
    expect(isKept(shopReach) && shopReach.subjects).toEqual(['checkout']);
    expect(isKept(adminReach) && adminReach.subjects).toEqual(['users']);
  });

  it('makes a broken answer a thrown error, never an empty history', async () => {
    // The client's rule, asserted from this side: a 401 must not be able to
    // become the sentence "nothing has drifted".
    const { url } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: 'wrong-token-entirely' });

    await expect(store.churn('Button', {})).rejects.toThrow(/401/);
  });

  it('reports the arrival of a component in subjects it did not appear in before', async () => {
    const { url } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });

    const before = '2026-01-05T10:00:00.000Z';
    await store.record(
      run({ run: 'r0', commit: 'c0', at: before }),
      [observation({ run: 'r0', commit: 'c0', at: before })],
      [],
    );
    const inside = '2026-02-05T10:00:00.000Z';
    await store.record(
      run({ run: 'r1', commit: 'c1', at: inside }),
      [
        observation({ run: 'r1', commit: 'c1', at: inside }),
        observation({ run: 'r1', commit: 'c1', at: inside, subject: 'settings' }),
      ],
      [],
    );

    const reach = await store.reach('Button', { since: '2026-02-01T00:00:00.000Z' });
    expect(isKept(reach) && reach.subjects).toEqual(['checkout', 'settings']);
    expect(isKept(reach) && reach.arrived).toEqual(['settings']);
  });

  it('answers the read a run makes before it writes, so only movement is written', async () => {
    // The round trip the whole record depends on. Without it the write rule — a
    // row only when a hash moves — is unimplementable, which is why this code sat
    // built and unreachable with nothing crossing the wire.
    const { url } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });

    await store.record(run(), [observation()], []);

    const current = await store.current(['checkout']);
    expect(isKept(current)).toBe(true);
    expect(isKept(current) ? current.observations.map((row) => row.hash) : []).toEqual(['h-1']);

    // And the point of asking: the same hashes, observed again, produce no rows.
    const unchanged = observationsFrom(
      [{ component: 'Button', instances: 1, structure: 'h-1' as Digest }],
      {
        project: 'shop',
        subject: 'checkout',
        run: 'run-2',
        commit: 'bbbb',
        profile: 'chromium',
        at: '2026-03-02T10:00:00.000Z',
        accepted: true,
      },
      isKept(current) ? current.observations : [],
    );
    expect(unchanged).toEqual([]);
  });

  /** @spec TLA+ ../../../tools/tla-test-plans/evidence/SweepHistory.tla */
  it.each(sweepHistory)('carries sweep scope across the wire and answers how often it has happened', async (exported) => {
    const plan = replaying(exported);
    // The whole longitudinal half in one round trip: a run reports that a subject
    // did not read the same way twice, and a later question gets a rate whose
    // denominator is the sweeps that actually asked.
    const { url } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });

    const subjectsByScope: Readonly<Record<string, readonly string[]>> = {
      examined: ['checkout'], unreported: ['checkout'], other: ['settings'], failed: [],
    };
    for (const [position, { id, scope, unstable }] of plan.runs.entries()) {
      const index = position + 1;
      const at = `2026-03-0${index}T10:00:00.000Z`;
      const examinedSubjects = subjectsByScope[scope];
      await store.record(
        run({ run: `r${id}`, commit: `c${id}`, at, swept: scope !== 'ordinary', ...(examinedSubjects === undefined ? {} : { examinedSubjects }) }),
        [],
        [],
        scope === 'unreported' ? undefined : !unstable
          ? []
          : [
              {
                project: 'shop',
                subject: 'checkout',
                component: 'Clock',
                band: 'content',
                profile: 'chromium',
                commit: `c${id}`,
                run: `r${id}`,
                at,
              },
            ],
      );
    }

    const answer = await store.flakiness('checkout', {});
    expect(isKept(answer)).toBe(true);
    if (!isKept(answer)) return;

    expect(answer).toMatchObject({
      runs: new Set(plan.runs.map(({ id }) => id)).size,
      sweeps: plan.sweeps,
      occurrences: plan.occurrences,
      sweepsSince: plan.sweepsSince,
      causes: [{ component: 'Clock', band: 'content', runs: plan.occurrences }],
    });
    expect(answer.rate).toBeCloseTo(plan.occurrences / plan.sweeps);

    const capped = await store.flakiness('checkout', { limit: 1 });
    expect(capped).toMatchObject({
      sweeps: 1, rate: Number(plan.capDisagrees), sweepsSince: 0, omittedExaminations: plan.sweeps - 1,
    });
    const later = await store.flakiness('checkout', { since: '2026-03-02T12:00:00.000Z' });
    expect(later).toMatchObject({ sweeps: 3, occurrences: 1, rate: 1 / 3, sweepsSince: 2 });
    const earlier = await store.flakiness('checkout', { until: '2026-03-02T12:00:00.000Z' });
    expect(earlier).toMatchObject({ sweeps: 1, occurrences: 1, rate: 1, sweepsSince: 0 });
  });

  it('does not lend an examination to an ordinary instability from the same workflow', async () => {
    const { url } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });
    const ordinary = run({ run: 'shared', swept: false });
    await store.record(ordinary, [], [], [{ ...ordinary, subject: 'checkout' }]);
    const clean = { ...ordinary, swept: true, examinedSubjects: ['checkout'], at: '2026-03-02T00:00:00.000Z' };
    await store.record(clean, [], [], [{ ...clean, run: 'other-workflow', profile: 'jsdom', subject: 'checkout' }]);

    const answer = await store.flakiness('checkout', {});
    expect(answer).toMatchObject({ runs: 1, occurrences: 1, sweeps: 1, rate: 0, sweepsSince: 0 });
  });

  it('keeps the instability of a retained examination when a limit omits its detailed occurrence', async () => {
    const { url } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });
    const examined = run({ run: 'sweep', swept: true, examinedSubjects: ['checkout'] });
    const later = run({ run: 'ordinary', at: '2026-03-02T00:00:00.000Z' });
    await store.record(examined, [], [], [{ ...examined, subject: 'checkout' }]);
    await store.record(later, [], [], [{ ...later, subject: 'checkout' }]);
    await store.record(run({ run: 'quiet', at: '2026-03-03T00:00:00.000Z' }), [], []);

    const answer = await store.flakiness('checkout', { limit: 1 });
    expect(answer).toMatchObject({ occurrences: 0, sweeps: 1, rate: 1, sweepsSince: 0, lastRun: 'sweep' });
  });

  it('keeps identically named runs from two projects apart in an unscoped flakiness query', async () => {
    const { url, backend } = await serve();
    const legacy = run({ project: 'legacy', swept: true });
    await backend.append(legacy, [], [], [{ ...legacy, subject: 'checkout' }]);
    await backend.append(run({ project: 'current', swept: true, examinedSubjects: ['checkout'] }), [], [], []);

    const response = await fetch(`${url}/v1/flakiness?subject=checkout`, { headers: authorized });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ runs: 2, sweeps: 1, occurrences: 1, rate: 0 });
  });

  it('refuses an instability naming a frequency band that is not one', async () => {
    // The store is append-only, so the door is the last moment anything can be
    // refused — and a band nothing recognises is a row every later query skips
    // while the count it belonged to reads as complete.
    const { url, backend } = await serve();
    const response = await fetch(`${url}${OBSERVATIONS_PATH}`, {
      method: 'POST',
      headers: { ...authorized, 'content-type': 'application/json' },
      body: JSON.stringify({
        run: run(),
        observations: [],
        tokens: [],
        instabilities: [
          {
            project: 'shop',
            subject: 'checkout',
            band: 'structure',
            profile: 'chromium',
            commit: 'aaaa',
            run: 'run-1',
            at: '2026-03-01T10:00:00.000Z',
          },
        ],
      }),
    });

    expect(response.status).toBe(400);
    // `structure` is a real band — of the *other* axis. Naming both lists is what
    // keeps that mix-up from reading as a typo.
    expect(JSON.stringify(await response.json())).toContain('a11y, geometry, token, content');
    expect((await backend.runsIn({})).rows).toHaveLength(0);
  });

  it('counts a change only once a reviewer has accepted it, which happens after the run', async () => {
    // The whole point of the second table. A run writes every row unapproved —
    // it cannot know — so a churn asked before anybody reviewed reports zero
    // changes, and the same window after an acceptance reports the change.
    const { url } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });

    // As a run writes them: unapproved, because a run cannot know.
    await store.record(run(), [observation({ accepted: false })], []);

    const before = await store.churn('Button', {});
    expect(isKept(before) && before.changedRuns).toBe(0);
    expect(isKept(before) && before.rejectedRuns).toBe(1);

    await store.approve([
      { project: 'shop', subject: 'checkout', run: 'run-1', at: '2026-03-01T12:00:00.000Z' },
    ]);

    const after = await store.churn('Button', {});
    expect(isKept(after) && after.changedRuns).toBe(1);
    expect(isKept(after) && after.rejectedRuns).toBe(0);
  });

  it('treats approving twice as approving once', async () => {
    // A reviewer who clicks accept a second time has not made a second decision,
    // and a refusal would turn that into a failed command with a promoted
    // baseline already on disk.
    const { url, backend } = await serve();
    const store = createHttpHistoryStore({ endpoint: url, token: TOKEN, project: 'shop' });
    const approval = {
      project: 'shop',
      subject: 'checkout',
      run: 'run-1',
      at: '2026-03-01T12:00:00.000Z',
    };

    await store.record(run(), [observation({ accepted: false })], []);
    await store.approve([approval]);
    await store.approve([approval]);

    expect((await backend.approvalsOf({ project: 'shop' })).rows).toHaveLength(1);
  });

  it('refuses a subject list longer than one request may carry rather than trimming the answer', async () => {
    // The only refusal here that is about size rather than shape, and it is the
    // opposite of every other cap in this service: the answer is not allowed to
    // be short, because a missing previous row is indistinguishable from a hash
    // that was never recorded — so the run appends a change that did not happen.
    const { url } = await serve();
    const response = await fetch(`${url}${CURRENT_PATH}`, {
      method: 'POST',
      headers: { ...authorized, 'content-type': 'application/json' },
      body: JSON.stringify({
        subjects: Array.from({ length: MAX_CURRENT_SUBJECTS + 1 }, (_, index) => `s${index}`),
      }),
    });

    expect(response.status).toBe(400);
    expect(JSON.stringify(await response.json())).toContain('is not trimmed to fit');
  });

  it('refuses a body larger than the configured ceiling instead of parsing part of it', async () => {
    const backend = createSqliteBackend({ path: ':memory:' });
    backends.push(backend);
    const service = await serveHistory({ backend, token: TOKEN, maxBodyBytes: 64 });
    services.push(service);

    const response = await fetch(`${service.url}${OBSERVATIONS_PATH}`, {
      method: 'POST',
      headers: { ...authorized, 'content-type': 'application/json' },
      body: JSON.stringify({ run: run(), observations: [observation()], tokens: [] }),
    });

    expect(response.status).toBe(413);
    expect((await backend.runsIn({})).rows).toHaveLength(0);
  });

  it('serves the paths the client package declares, not paths of its own', async () => {
    // The version prefix exists so a mismatch 404s loudly. Asserting the literal
    // list here means renaming a route in one package fails in the other.
    const { url } = await serve();
    for (const path of [LAST_CHANGED_PATH, CHURN_PATH, VALUE_JOURNEY_PATH, REACH_PATH]) {
      const response = await fetch(`${url}${path}?component=Button&subject=checkout&token=--x`, {
        headers: authorized,
      });
      expect([path, response.status]).toEqual([path, 200]);
    }
  });
});
