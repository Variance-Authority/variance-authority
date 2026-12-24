// Where a build came from, through the whole handler and the real SQL: what a
// push says of its commit, its pull request and its CI run, and what is read back.

import { beforeEach, describe, expect, it } from 'vitest';
import { ingest } from './__fixtures__/review.js';
import type { BuildSummary } from './review-types.js';
import { bearerPolicy, createMemoryR2, createSqliteD1 } from './testing.js';
import { createTribunal, type Tribunal } from './worker.js';

const INGEST = 'ingest-token-0123456789';
const REVIEW = 'review-token-0123456789';
const REPOSITORY = 'https://github.example/shop/front';
const SOURCE = {
  title: 'Round the corners',
  commit: `${REPOSITORY}/commit/0a1b2c3d`,
  pull: { number: 95, address: `${REPOSITORY}/pull/95` },
  run: `${REPOSITORY}/actions/runs/9`,
};

let worker: Tribunal;

beforeEach(async () => {
  worker = createTribunal({
    db: await createSqliteD1(),
    bucket: createMemoryR2(),
    project: 'shop',
    policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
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

async function read(path: string): Promise<unknown> {
  const answer = await call(path, REVIEW);
  expect(answer.status).toBe(200);
  return answer.json();
}

describe('where a build came from', () => {
  it('is read back with the build and in the list, as it was pushed', async () => {
    expect((await call('/review/builds', INGEST, { ...ingest(), source: SOURCE })).status).toBe(201);

    expect(await read('/review/builds/ci-1001')).toMatchObject({ source: SOURCE });
    const { builds } = (await read('/review/builds')) as { builds: readonly BuildSummary[] };
    expect(builds.map((build) => build.source)).toEqual([SOURCE]);
  });

  it('is absent from a build pushed without it', async () => {
    expect((await call('/review/builds', INGEST, ingest())).status).toBe(201);

    expect(await read('/review/builds/ci-1001')).not.toHaveProperty('source');
  });

  it.each([
    ['a title that is not text', { title: 7 }, 'source.title'],
    ['a pull request that is not a number', { pull: { number: '95', address: REPOSITORY } }, 'source.pull.number'],
    ['a pull request nobody could open', { pull: { number: 0, address: REPOSITORY } }, 'source.pull.number'],
    ['a pull request that is nowhere', { pull: { number: 95 } }, 'source.pull.address'],
  ])('is refused with %s', async (_what, source, names) => {
    const answer = await call('/review/builds', INGEST, { ...ingest(), source });

    expect(answer.status).toBe(400);
    expect(await answer.text()).toContain(names);
  });
});
