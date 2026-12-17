// The map read, through the whole handler, of what the share's own client wrote.

import { httpLineCell, publishLine, type ShareLine } from '@variance-authority/core/share';
import { encodeMap, MAP_ENTRY, type DrawnMap } from '@variance-authority/report/map';
import { variancePrecondition } from '@variance-authority/sense/precondition';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bearerPolicy, createMemoryR2, createSqliteD1 } from './testing.js';
import { createTribunal, type Tribunal } from './worker.js';

const INGEST = 'ingest-token-0123456789';
const REVIEW = 'review-token-0123456789';
const ORIGIN = 'https://variance.example.com';
const MAIN: ShareLine = { kind: 'mainline', name: 'main' };
const COMMITTED = '2026-06-01T10:00:00+00:00';

const mapOf = (name: string): DrawnMap => ({ current: true, areas: [], roles: [], packages: [{ package: name, directory: name, layer: 1, takes: [] }] });

let worker: Tribunal;

beforeEach(async () => {
  variancePrecondition('fixture', { network: 'stubbed' });
  worker = createTribunal({
    db: await createSqliteD1(),
    bucket: createMemoryR2(),
    project: 'shop',
    policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
  });
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => worker.fetch(new Request(url, init)));
});

afterEach(() => vi.unstubAllGlobals());

const publish = (line: ShareLine, name: string, commit: string, bytes: Uint8Array) =>
  publishLine(httpLineCell({ endpoint: `${ORIGIN}/share/`, headers: { authorization: `Bearer ${INGEST}` } }), line, [{ name, commit, bytes }], {
    descends: async () => false,
    image: async () => bytes,
  });

async function asked(path = '/review/map', token = REVIEW): Promise<readonly [number, unknown]> {
  const answer = await worker.fetch(new Request(`${ORIGIN}${path}`, { headers: { authorization: `Bearer ${token}` } }));
  return [answer.status, await answer.json()];
}

describe('the map a mainline published', () => {
  it('is answered with its commit and when that was made, and a branch does not replace it', async () => {
    await publish(MAIN, MAP_ENTRY, 'aaaa', encodeMap({ committed: COMMITTED, map: mapOf('kit') }));
    await publish({ kind: 'branch', name: 'main' }, MAP_ENTRY, 'bbbb', encodeMap({ committed: COMMITTED, map: mapOf('other') }));
    expect(await asked()).toEqual([200, { line: 'main', published: { commit: 'aaaa', committed: COMMITTED, map: mapOf('kit') } }]);
  });

  it('is read of the mainline the request names', async () => {
    await publish({ kind: 'mainline', name: 'release/2.0' }, MAP_ENTRY, 'aaaa', encodeMap({ committed: COMMITTED, map: mapOf('kit') }));
    expect(await asked('/review/map?line=release/2.0')).toMatchObject([200, { line: 'release/2.0', published: { commit: 'aaaa' } }]);
  });

  it('is said to be missing when nothing is published, and when the line holds no map', async () => {
    expect(await asked()).toEqual([200, { line: 'main' }]);
    await publish(MAIN, 'report-v1', 'aaaa', new Uint8Array([1]));
    expect(await asked()).toEqual([200, { line: 'main' }]);
  });

  it('is named by its formats when a newer CLI wrote it', async () => {
    await publish(MAIN, 'map-v9', 'aaaa', new Uint8Array([1]));
    expect(await asked()).toEqual([200, { line: 'main', newer: ['map-v9'] }]);
  });

  it('is a failure, and not a missing map, when its bytes are no map', async () => {
    await publish(MAIN, MAP_ENTRY, 'aaaa', new Uint8Array([1]));
    expect(await asked()).toEqual([500, { error: 'the map published for mainline main cannot be read: it is not a map' }]);
  });

  it('is refused to the credential CI holds', async () => {
    expect((await asked('/review/map', INGEST))[0]).toBe(403);
  });
});
