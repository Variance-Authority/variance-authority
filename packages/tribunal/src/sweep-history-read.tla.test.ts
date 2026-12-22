import { expect } from 'vitest';
import { replays } from '../../../tools/tla-replay.js';
import type { D1PreparedLike } from './bindings.js';
import cases from './sweep-history-read.cases.json' with { type: 'json' };
import { createTribunal } from './worker.js';
import { bearerPolicy, createMemoryR2, createSqliteD1 } from './testing.js';

const INGEST = 'ingest-token-0123456789';
const REVIEW = 'review-token-0123456789';
const HOST = 'https://variance.example.com';

interface Flakiness {
  readonly runs: number;
  readonly sweeps: number;
  readonly occurrences: number;
}

/** @spec TLA+ ../../../tools/tla-test-plans/evidence/SweepHistoryRead.tla */
replays('reads one snapshot when the commit precedes the read: $appendBeforeRead', cases, async ({ appendBeforeRead }) => {
  const db = await createSqliteD1();
  const settings = {
    bucket: createMemoryR2(), project: 'todomvc', policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
  };
  const writer = createTribunal({ ...settings, db });
  const scoped = {
    project: 'todomvc', run: 'concurrent', commit: 'c-concurrent', profile: 'chromium', at: '2026-06-01T00:00:00.000Z',
    swept: true, examinedSubjects: ['story:card'],
  };
  const commit = async () => {
    const result = await writer.fetch(new Request(`${HOST}/v1/observations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${INGEST}` },
      body: JSON.stringify({
        run: scoped, observations: [], tokens: [],
        instabilities: [{ ...scoped, subject: 'story:card', component: 'Card' }],
      }),
    }));
    expect(result.status).toBe(204);
  };
  let committed = appendBeforeRead;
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
    ...settings,
    db: {
      ...db,
      prepare(sql) {
        const statement = db.prepare(sql);
        return /FROM instabilities/.test(sql) ? intercept(statement) : statement;
      },
    },
  });
  const read = async () => {
    const response = await reader.fetch(new Request(`${HOST}/v1/flakiness?subject=story:card`, {
      headers: { authorization: `Bearer ${REVIEW}` },
    }));
    return await response.json() as Flakiness;
  };

  const first = await read();
  expect(committed).toBe(true);
  const causes = [{ component: 'Card', runs: 1 }];
  expect(first).toMatchObject({ causes: appendBeforeRead ? causes : [], omittedRuns: 0, omittedOccurrences: 0 });
  if (appendBeforeRead) expect(first).toHaveProperty('rate', 1);
  else expect(first).not.toHaveProperty('rate');
  expect(await read()).toMatchObject({ runs: 1, sweeps: 1, occurrences: 1, rate: 1, causes });

  const { runs, sweeps, occurrences } = first;
  return { runs, sweeps, occurrences };
});
