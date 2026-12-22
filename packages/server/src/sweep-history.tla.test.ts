import { expect, onTestFinished } from 'vitest';
import { isKept } from '@variance-authority/history';
import { createHttpHistoryStore } from '@variance-authority/history/client';
import { replays } from '../../../tools/tla-replay.js';
import { createSqliteBackend } from './backend-sqlite.js';
import { serveHistory } from './http.js';
import cases from './sweep-history.cases.json' with { type: 'json' };

const TOKEN = 'a-very-long-operator-token';

const subjectsByScope: Readonly<Record<string, readonly string[]>> = {
  examined: ['checkout'], unreported: ['checkout'], other: ['settings'], failed: [],
};

/** @spec TLA+ ../../../tools/tla-test-plans/evidence/SweepHistory.tla */
replays('carries sweep scope across the wire and answers how often it has happened', cases, async ({ runs }) => {
  // The whole longitudinal half in one round trip: a run reports that a subject
  // did not read the same way twice, and a later question gets a rate whose
  // denominator is the sweeps that actually asked.
  const backend = createSqliteBackend({ path: ':memory:' });
  onTestFinished(() => backend.close());
  const service = await serveHistory({ backend, token: TOKEN });
  onTestFinished(() => service.close());
  const store = createHttpHistoryStore({ endpoint: service.url, token: TOKEN, project: 'shop' });

  for (const [position, { id, scope, unstable }] of runs.entries()) {
    const at = `2026-03-0${position + 1}T10:00:00.000Z`;
    const examinedSubjects = subjectsByScope[scope];
    const run = { project: 'shop', run: `r${id}`, commit: `c${id}`, profile: 'chromium', at };
    const instability = { ...run, subject: 'checkout', component: 'Clock', band: 'content' as const };
    await store.record(
      { ...run, swept: scope !== 'ordinary', ...(examinedSubjects === undefined ? {} : { examinedSubjects }) },
      [],
      [],
      scope === 'unreported' ? undefined : unstable ? [instability] : [],
    );
  }

  const answer = await store.flakiness('checkout', {});
  const capped = await store.flakiness('checkout', { limit: 1 });
  if (!isKept(answer) || !isKept(capped)) throw new Error('The service keeps no history');
  const { occurrences, sweeps, sweepsSince } = answer;
  expect(answer).toMatchObject({
    runs: new Set(runs.map(({ id }) => id)).size,
    causes: [{ component: 'Clock', band: 'content', runs: occurrences }],
  });
  expect(answer.rate).toBeCloseTo(occurrences / sweeps);
  expect(capped).toMatchObject({ sweeps: 1, rate: 1, sweepsSince: 0, omittedExaminations: sweeps - 1 });

  const later = await store.flakiness('checkout', { since: '2026-03-02T12:00:00.000Z' });
  expect(later).toMatchObject({ sweeps: 3, occurrences: 1, rate: 1 / 3, sweepsSince: 2 });
  const earlier = await store.flakiness('checkout', { until: '2026-03-02T12:00:00.000Z' });
  expect(earlier).toMatchObject({ sweeps: 1, occurrences: 1, rate: 1, sweepsSince: 0 });

  return { occurrences, sweeps, sweepsSince, capDisagrees: capped.rate !== answer.rate };
});
